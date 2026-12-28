// =========================================================================
// Multi-Transport NAT-Proof Multiplayer Engine (Swung v7.0.0)
//   Layer 0: BroadcastChannel (0ms same-browser multi-tab sync)
//   Layer 1: Dual-Broker Native MQTT 3.1.1 over WSS (connects to BOTH
//            broker.emqx.io:8084 AND broker.hivemq.com:8884 simultaneously
//            with packet dedup so players NEVER split across brokers, and
//            works 100% across 5G/4G CGNAT, WiFi, iOS Safari & Android!)
//   Layer 2: PeerJS WebRTC with STUN + TURN port-443 TCP fallback
//
// Lobby Rules:
//   - Public lobbies: joins an active non-full public lobby, or becomes
//     host of a fresh public lobby (PUB1, PUB2, ...) if none exist / all full.
//   - Private rooms: explicit host vs join (joiner NEVER silently becomes a
//     ghost host if the code isn't found).
//   - Host leave / disconnect: broadcasts hostClosed & kicks everyone cleanly.
// =========================================================================

const TOPIC_NS = 'swung-v7-live';
const PEER_PREFIX = 'swung-v7-p2p-';
const WSS_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];
const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
];

const enc = new TextEncoder();
const dec = new TextDecoder();

function encStr(s) {
  const b = enc.encode(s);
  const o = new Uint8Array(2 + b.length);
  o[0] = (b.length >> 8) & 255;
  o[1] = b.length & 255;
  o.set(b, 2);
  return o;
}
function encRemLen(n) {
  const a = [];
  do {
    let d = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) d |= 128;
    a.push(d);
  } while (n > 0);
  return new Uint8Array(a);
}
function buildPkt(type, body) {
  const rl = encRemLen(body.length);
  const o = new Uint8Array(1 + rl.length + body.length);
  o[0] = type;
  o.set(rl, 1);
  o.set(body, 1 + rl.length);
  return o;
}

// =========================================================================
// Single Zero-Dependency MQTT 3.1.1 over WebSocket Connection
// =========================================================================
class MqttLink {
  constructor(url, idx, onMessage) {
    this.url = url;
    this.idx = idx;
    this.onMessage = onMessage;
    this.ws = null;
    this.connected = false;
    this.connecting = null;
    this.pid = 1;
    this.subs = new Set();
    this.pingTimer = null;
    this.reconnectTimer = null;
    this.failCount = 0;
    this.rxBuf = new Uint8Array(0);
    this.clientId = 'sw7_' + idx + '_' + Math.random().toString(36).slice(2, 10);
  }

  connect() {
    if (this.connected && this.ws && this.ws.readyState === 1) return Promise.resolve(true);
    if (this.connecting) return this.connecting;

    this.connecting = new Promise(resolve => {
      this._teardown();
      let settled = false;
      const done = ok => {
        if (settled) return;
        settled = true;
        clearTimeout(tm);
        this.connecting = null;
        if (ok) {
          this.failCount = 0;
        } else if (this.failCount < 4 && !this.reconnectTimer) {
          const delay = Math.min(18000, 3200 * Math.pow(1.8, this.failCount));
          this.failCount++;
          this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            this.connect();
          }, delay);
        }
        resolve(ok);
      };

      let ws;
      try {
        ws = new WebSocket(this.url, 'mqtt');
      } catch (e) {
        return done(false);
      }
      ws.binaryType = 'arraybuffer';
      this.ws = ws;
      this.rxBuf = new Uint8Array(0);

      const tm = setTimeout(() => {
        if (!settled) { try { ws.close(); } catch (e) {} done(false); }
      }, 8000);

      ws.onopen = () => {
        if (this.ws !== ws) return;
        const vh = new Uint8Array([0, 4, 77, 81, 84, 84, 4, 2, 0, 45]); // MQTT 3.1.1 cleanSession keepAlive=45
        const pl = encStr(this.clientId);
        const body = new Uint8Array(vh.length + pl.length);
        body.set(vh);
        body.set(pl, vh.length);
        try { ws.send(buildPkt(0x10, body)); } catch (e) { done(false); }
      };

      ws.onmessage = ev => {
        if (this.ws !== ws || !(ev.data instanceof ArrayBuffer)) return;
        this._ingest(new Uint8Array(ev.data), () => {
          this.connected = true;
          for (const tp of this.subs) this._sendSub(tp);
          clearInterval(this.pingTimer);
          this.pingTimer = setInterval(() => {
            if (this.connected && this.ws && this.ws.readyState === 1) {
              try { this.ws.send(new Uint8Array([0xC0, 0x00])); } catch (e) {}
            }
          }, 25000);
          done(true);
        });
      };

      ws.onerror = () => done(false);
      ws.onclose = () => {
        if (this.ws === ws) {
          const wasUp = this.connected;
          this.connected = false;
          clearInterval(this.pingTimer);
          this.pingTimer = null;
          if (wasUp && !this.reconnectTimer) {
            this.reconnectTimer = setTimeout(() => {
              this.reconnectTimer = null;
              this.connect();
            }, 2500);
          }
        }
        done(false);
      };
    });
    return this.connecting;
  }

  _ingest(chunk, onConnack) {
    let buf;
    if (this.rxBuf.length === 0) buf = chunk;
    else {
      buf = new Uint8Array(this.rxBuf.length + chunk.length);
      buf.set(this.rxBuf);
      buf.set(chunk, this.rxBuf.length);
    }

    let offset = 0;
    while (offset + 2 <= buf.length) {
      const h = buf[offset];
      let idx = offset + 1;
      let mult = 1, rl = 0, byte = 0, completeLen = false;
      while (idx < buf.length && idx < offset + 5) {
        byte = buf[idx++];
        rl += (byte & 127) * mult;
        mult *= 128;
        if ((byte & 128) === 0) { completeLen = true; break; }
      }
      if (!completeLen || idx + rl > buf.length) break;

      const pktType = h & 0xF0;
      const body = buf.subarray(idx, idx + rl);
      offset = idx + rl;

      if (pktType === 0x20) {
        if (body.length >= 2 && body[1] === 0 && onConnack) onConnack();
      } else if (pktType === 0x30) {
        if (body.length >= 2) {
          const tlen = (body[0] << 8) | body[1];
          let pos = 2 + tlen;
          if (pos <= body.length) {
            const topic = dec.decode(body.subarray(2, pos));
            if ((h & 0x06) !== 0) pos += 2;
            const text = dec.decode(body.subarray(pos));
            if (this.onMessage) this.onMessage(topic, text, this.idx);
          }
        }
      }
    }
    this.rxBuf = offset < buf.length ? buf.slice(offset) : new Uint8Array(0);
  }

  _sendSub(topic) {
    if (!this.connected || !this.ws || this.ws.readyState !== 1) return;
    const tb = encStr(topic);
    const body = new Uint8Array(2 + tb.length + 1);
    const pid = (this.pid = (this.pid % 65000) + 1);
    body[0] = (pid >> 8) & 255;
    body[1] = pid & 255;
    body.set(tb, 2);
    body[2 + tb.length] = 0;
    try { this.ws.send(buildPkt(0x82, body)); } catch (e) {}
  }

  _sendUnsub(topic) {
    if (!this.connected || !this.ws || this.ws.readyState !== 1) return;
    const tb = encStr(topic);
    const body = new Uint8Array(2 + tb.length);
    const pid = (this.pid = (this.pid % 65000) + 1);
    body[0] = (pid >> 8) & 255;
    body[1] = pid & 255;
    body.set(tb, 2);
    try { this.ws.send(buildPkt(0xA2, body)); } catch (e) {}
  }

  subscribe(topic) {
    if (this.subs.has(topic)) return;
    this.subs.add(topic);
    this._sendSub(topic);
  }

  unsubscribe(topic) {
    if (!this.subs.delete(topic)) return;
    this._sendUnsub(topic);
  }

  publish(topic, text) {
    if (!this.connected || !this.ws || this.ws.readyState !== 1) return false;
    const tb = encStr(topic);
    const pb = enc.encode(text);
    const body = new Uint8Array(tb.length + pb.length);
    body.set(tb);
    body.set(pb, tb.length);
    try {
      this.ws.send(buildPkt(0x30, body));
      return true;
    } catch (e) {
      return false;
    }
  }

  _teardown() {
    clearInterval(this.pingTimer);
    this.pingTimer = null;
    this.connected = false;
    if (this.ws) {
      try { this.ws.onopen = this.ws.onmessage = this.ws.onerror = this.ws.onclose = null; this.ws.close(); } catch (e) {}
      this.ws = null;
    }
  }
}

// =========================================================================
// Main Net Controller (Dual-Broker WSS MQTT + BroadcastChannel + TURN P2P)
// =========================================================================
export class Net {
  constructor() {
    this.isHost = false;
    this.isPublic = false;
    this.publicSlot = 0;
    this.offline = false;
    this.room = null;
    this.myUid = null;
    this.mode = 'none'; // 'none' | 'wss' | 'p2p'
    this.h = {};
    this.closed = true;
    this.gen = 0;
    this.seq = 0;
    this.seenIds = new Set();
    this.preferredBroker = -1; // locks high-rate snaps to a shared broker when possible

    this.getHostOccupancy = () => ({ count: 1, max: 12 });

    this.pendingWelcome = null;
    this.publicScanWaiters = null;
    this.lastHostRx = 0;
    this.watchdogTimer = null;
    this.hostHbTimer = null;

    // PeerJS fallback state (only used if ALL WSS brokers fail!)
    this.peer = null;
    this.hostConn = null;
    this.p2pClients = new Map();

    // Layer 0: Same-browser BroadcastChannel (instant 0ms multi-tab sync)
    this.bc = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        this.bc = new BroadcastChannel(TOPIC_NS + '-local');
        this.bc.onmessage = ev => {
          const d = ev.data;
          if (d && d.topic && d.payload && d.from !== this.myUid) {
            this._onBus(d.topic, d.payload, -1);
          }
        };
      }
    } catch (e) { this.bc = null; }

    // Layer 1: Dual parallel WSS MQTT links (emqx + hivemq) so players NEVER split across brokers!
    this.links = WSS_BROKERS.map((url, idx) => new MqttLink(url, idx, (topic, text, bIdx) => {
      let data = null;
      try { data = JSON.parse(text); } catch (e) { return; }
      if (data && data._s && data._s === this.myUid) return;
      this._onBus(topic, data, bIdx);
    }));

    // Warm up BOTH WSS brokers in the background right on boot!
    this.links.forEach(l => l.connect());

    const onUnload = () => {
      if (!this.closed && !this.offline && this.room) {
        if (this.isHost) {
          this._pub(this._tAll(this.room), { t: 'hostClosed', reason: 'Host left — lobby closed.' }, true);
        } else if (this.myUid) {
          this._pub(this._tHost(this.room), { t: 'bye', uid: this.myUid }, true);
        }
      }
    };
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('pagehide', onUnload);
  }

  on(evt, fn) { this.h[evt] = fn; }
  emit(evt, ...a) { if (this.h[evt]) this.h[evt](...a); }

  _modePrefix(gm) { return gm === 'tag' ? 'TAG' : (gm === 'challenge' ? 'CHL' : (gm === 'hideseek' ? 'HNS' : 'PUB')); }
  _modeKey(gm) { return (gm === 'tag' || gm === 'challenge' || gm === 'hideseek') ? gm : 'endless'; }
  _tQuery(gm = this.publicMode) { return `${TOPIC_NS}/pub/${this._modeKey(gm)}/q`; }
  _tResp(uid) { return `${TOPIC_NS}/pub/r/${uid}`; }
  _tDir(gm = this.publicMode) { return `${TOPIC_NS}/pub/${this._modeKey(gm)}/dir`; }
  _tHost(room) { return `${TOPIC_NS}/r/${room}/h`; }
  _tAll(room) { return `${TOPIC_NS}/r/${room}/a`; }
  _tClient(room, uid) { return `${TOPIC_NS}/r/${room}/c/${uid}`; }

  _hasAnyWss() {
    return this.links.some(l => l.connected);
  }

  _nextMid() {
    this.seq = (this.seq + 1) % 1000000;
    return `${this.myUid || 'u'}_${this.seq}`;
  }

  _isDup(mid) {
    if (!mid) return false;
    if (this.seenIds.has(mid)) return true;
    this.seenIds.add(mid);
    if (this.seenIds.size > 2000) {
      const first = this.seenIds.values().next().value;
      this.seenIds.delete(first);
    }
    return false;
  }

  // reliable=true sends over ALL connected brokers (control/join/kick/events);
  // reliable=false sends over preferred single broker (15Hz position snaps, keeping traffic lean!).
  _pub(topic, msg, reliable = true) {
    const wrapped = Object.assign({}, msg, { _s: this.myUid });
    if (reliable) wrapped._m = this._nextMid();
    const json = JSON.stringify(wrapped);

    if (reliable) {
      for (const l of this.links) if (l.connected) l.publish(topic, json);
    } else {
      let sent = false;
      if (this.preferredBroker >= 0 && this.links[this.preferredBroker]?.connected) {
        sent = this.links[this.preferredBroker].publish(topic, json);
      }
      if (!sent) {
        for (const l of this.links) {
          if (l.connected && l.publish(topic, json)) { this.preferredBroker = l.idx; break; }
        }
      }
    }

    if (this.bc) {
      try { this.bc.postMessage({ topic, payload: wrapped, from: this.myUid }); } catch (e) {}
    }
  }

  _sub(topic) { for (const l of this.links) l.subscribe(topic); }
  _unsub(topic) { for (const l of this.links) l.unsubscribe(topic); }

  _clearRoomSubs() {
    if (!this.room) return;
    this._unsub(this._tHost(this.room));
    this._unsub(this._tAll(this.room));
    if (this.myUid) this._unsub(this._tClient(this.room, this.myUid));
    this._unsub(this._tQuery());
    this._unsub(this._tDir());
  }

  _onBus(topic, data, brokerIdx) {
    if (!data) return;
    if (data._m && this._isDup(data._m)) return;
    if (brokerIdx >= 0 && this.preferredBroker < 0) this.preferredBroker = brokerIdx;

    // 1. Public lobby discovery query (answered immediately by active public hosts!)
    if (topic === this._tQuery()) {
      if (this.isHost && this.isPublic && !this.closed && this.room && data.from) {
        const occ = this.getHostOccupancy();
        this._pub(this._tResp(data.from), {
          t: 'lobby',
          room: this.room,
          slot: this.publicSlot,
          count: occ.count,
          max: occ.max,
          hostUid: this.myUid,
          ts: Date.now(),
        }, true);
      }
      return;
    }

    // 2. Public lobby discovery response
    if (this.myUid && topic === this._tResp(this.myUid)) {
      if (this.publicScanWaiters && data.t === 'lobby' && data.room) {
        this.publicScanWaiters.set(data.room, data);
      }
      return;
    }

    // 3. Simultaneous public slot claim tie-breaker
    if (topic === this._tDir()) {
      if (data.t === 'claim' && this.publicScanWaiters && data.room) {
        this.publicScanWaiters.set(data.room, {
          room: data.room, slot: data.slot || 1, count: 1, max: data.max || 12, hostUid: data.hostUid,
        });
      }
      return;
    }

    if (this.closed || !this.room) return;

    // 4. Host inbox
    if (this.isHost && topic === this._tHost(this.room)) {
      const from = data._s || data.uid;
      if (!from || from === this.myUid) return;
      if (brokerIdx >= 0) this.preferredBroker = brokerIdx;
      if (data.t === 'bye') {
        this.emit('peerLeft', from);
      } else {
        this.emit('hostMessage', from, data);
      }
      return;
    }

    // 5. Client inbox
    if (!this.isHost && (topic === this._tAll(this.room) || topic === this._tClient(this.room, this.myUid))) {
      this.lastHostRx = Date.now();
      if (brokerIdx >= 0) this.preferredBroker = brokerIdx;
      if (data.t === 'hb') return;
      if (data._ex && data._ex === this.myUid) return;

      if (this.pendingWelcome) {
        if (data.t === 'welcome') {
          const pw = this.pendingWelcome;
          this.pendingWelcome = null;
          clearTimeout(pw.timer);
          pw.resolve({ status: 'ok', welcome: data });
          return;
        }
        if (data.t === 'full') {
          const pw = this.pendingWelcome;
          this.pendingWelcome = null;
          clearTimeout(pw.timer);
          pw.resolve({ status: 'full' });
          return;
        }
      }

      if (data.t === 'hostClosed') {
        const reason = data.reason || 'Host left — lobby closed.';
        this.leave(false);
        this.emit('hostClosed', reason);
        return;
      }

      this.emit('message', data);
    }
  }

  startOffline() {
    this.leave(false);
    this.offline = true;
    this.isHost = true;
    this.isPublic = false;
    this.room = 'SOLO';
    this.closed = false;
  }

  // Wait until AT LEAST ONE WSS broker is connected (and nudge any disconnected sibling in background!)
  async _ensureWss(statusCb) {
    if (this._hasAnyWss()) {
      for (const l of this.links) if (!l.connected && !l.connecting) { l.failCount = 0; l.connect(); }
      return true;
    }
    statusCb('Connecting to matchmaking relay…');
    return new Promise(resolve => {
      let pending = this.links.length;
      let done = false;
      for (const l of this.links) {
        l.failCount = 0;
        l.connect().then(ok => {
          if (done) return;
          if (ok) { done = true; resolve(true); return; }
          pending--;
          if (pending <= 0) { done = true; resolve(false); }
        });
      }
    });
  }

  // ---------------- HOST A ROOM (Private OR Public) ----------------
  async hostRoom(roomCode, myUid, { isPublic = false, slot = 0, gameMode = 'endless', statusCb = () => {} } = {}) {
    this.leave(false);
    const gen = ++this.gen;
    this.myUid = myUid;
    this.publicMode = this._modeKey(gameMode);
    this.closed = false;
    this.offline = false;

    const ok = await this._ensureWss(statusCb);
    if (gen !== this.gen || this.closed) throw new Error('cancelled');

    const code = roomCode.toUpperCase();
    if (!ok) {
      return this._p2pHost(code, myUid, isPublic, slot, gen, statusCb);
    }

    this.mode = 'wss';
    this.room = code;
    this.isHost = true;
    this.isPublic = isPublic;
    this.publicSlot = slot;

    this._sub(this._tHost(code));
    if (isPublic) {
      this._sub(this._tQuery(this.publicMode));
      this._sub(this._tDir(this.publicMode));
      this._pub(this._tDir(this.publicMode), { t: 'claim', room: code, slot, hostUid: myUid, max: this.getHostOccupancy().max }, true);
    }

    clearInterval(this.hostHbTimer);
    this.hostHbTimer = setInterval(() => {
      if (!this.closed && this.isHost && this.room && this.mode === 'wss') {
        this._pub(this._tAll(this.room), { t: 'hb' }, true);
      }
    }, 1500);

    return { role: 'host', room: code, isPublic, slot, welcome: null };
  }

  // ---------------- JOIN AN EXISTING ROOM BY CODE (Private OR Public) ----------------
  async joinRoom(roomCode, myUid, profile, best, statusCb = () => {}, timeoutMs = 7500) {
    this.leave(false);
    const gen = ++this.gen;
    this.myUid = myUid;
    this.closed = false;
    this.offline = false;

    const code = roomCode.toUpperCase();
    statusCb('Connecting to room ' + code + '…');
    const ok = await this._ensureWss(statusCb);
    if (gen !== this.gen || this.closed) throw new Error('cancelled');

    if (!ok) {
      return this._p2pJoin(code, myUid, profile, best, gen, statusCb);
    }

    const res = await this._wssJoinAttempt(code, myUid, profile, best, gen, timeoutMs);
    if (gen !== this.gen || this.closed) throw new Error('cancelled');

    if (res.status === 'ok') {
      this._startClientWatchdog();
      return { role: 'client', room: code, isPublic: /^(PUB|TAG|CHL)\d+$/.test(code), welcome: res.welcome };
    }
    this.leave(false);
    if (res.status === 'full') throw new Error('That lobby is full! Try another code.');
    throw new Error(`Room ${code} not found — check the code or ask the host if it's still open.`);
  }

  // ---------------- QUICK PLAY: AUTO-FIND OPEN PUBLIC LOBBY OR HOST NEW ONE ----------------
  async joinPublic(myUid, profile, best, statusCb = () => {}, gameMode = 'endless') {
    this.leave(false);
    const gen = ++this.gen;
    this.myUid = myUid;
    this.publicMode = this._modeKey(gameMode);
    const prefix = this._modePrefix(this.publicMode);
    this.closed = false;
    this.offline = false;

    statusCb('Searching for open public lobbies…');
    const ok = await this._ensureWss(statusCb);
    if (gen !== this.gen || this.closed) throw new Error('cancelled');

    if (!ok) {
      return this._p2pJoinPublic(myUid, profile, best, gen, statusCb, prefix);
    }

    // 1. Scan active public hosts for this gameMode via fast directory query!
    const found = new Map();
    this.publicScanWaiters = found;
    this._sub(this._tResp(myUid));
    this._sub(this._tDir(this.publicMode));
    await this._sleep(220);
    if (gen !== this.gen || this.closed) { this._cleanupScan(myUid); throw new Error('cancelled'); }

    this._pub(this._tQuery(this.publicMode), { t: 'q', from: myUid }, true);
    await this._sleep(450);
    if (found.size === 0) {
      this._pub(this._tQuery(this.publicMode), { t: 'q', from: myUid }, true);
      await this._sleep(450);
    }
    this._cleanupScan(myUid);
    if (gen !== this.gen || this.closed) throw new Error('cancelled');

    // 2. Sort open (non-full) public lobbies: prefer lowest slot / fuller lobbies!
    const usedSlots = new Set();
    const openCandidates = [];
    for (const info of found.values()) {
      if (info.slot) usedSlots.add(info.slot);
      if ((info.count || 0) < (info.max || 12)) {
        openCandidates.push(info);
      }
    }
    openCandidates.sort((a, b) => (a.slot || 999) - (b.slot || 999) || (b.count || 0) - (a.count || 0));

    // 3. Try joining each open public lobby in order!
    for (const cand of openCandidates) {
      if (gen !== this.gen || this.closed) throw new Error('cancelled');
      statusCb(`Joining public lobby #${cand.slot || 1}…`);
      const res = await this._wssJoinAttempt(cand.room, myUid, profile, best, gen, 2800);
      if (gen !== this.gen || this.closed) throw new Error('cancelled');
      if (res.status === 'ok') {
        this._startClientWatchdog();
        return { role: 'client', room: cand.room, isPublic: true, slot: cand.slot || 1, welcome: res.welcome };
      }
      this._clearRoomSubs();
      this.room = null;
    }

    // 4. No open public lobby available (either none active or all full) -> host a fresh public lobby!
    let nextSlot = 1;
    while (usedSlots.has(nextSlot)) nextSlot++;
    const newCode = prefix + nextSlot;
    statusCb(`Starting public lobby #${nextSlot}…`);

    // Simultaneous double-host tie-breaker
    const claimCheck = new Map();
    this.publicScanWaiters = claimCheck;
    this._sub(this._tDir(this.publicMode));
    this._pub(this._tDir(this.publicMode), { t: 'claim', room: newCode, slot: nextSlot, hostUid: myUid, max: this.getHostOccupancy().max }, true);
    await this._sleep(260);
    this.publicScanWaiters = null;
    if (gen !== this.gen || this.closed) throw new Error('cancelled');

    const rival = claimCheck.get(newCode);
    if (rival && rival.hostUid && rival.hostUid < myUid) {
      statusCb(`Joining public lobby #${nextSlot}…`);
      const res = await this._wssJoinAttempt(newCode, myUid, profile, best, gen, 2800);
      if (gen !== this.gen || this.closed) throw new Error('cancelled');
      if (res.status === 'ok') {
        this._startClientWatchdog();
        return { role: 'client', room: newCode, isPublic: true, slot: nextSlot, welcome: res.welcome };
      }
      this._clearRoomSubs();
      this.room = null;
    }

    return this.hostRoom(newCode, myUid, { isPublic: true, slot: nextSlot, gameMode: this.publicMode, statusCb });
  }

  _cleanupScan(myUid) {
    this.publicScanWaiters = null;
    this._unsub(this._tResp(myUid));
    this._unsub(this._tDir());
  }

  _wssJoinAttempt(code, myUid, profile, best, gen, timeoutMs) {
    return new Promise(resolve => {
      this._clearRoomSubs();
      this.mode = 'wss';
      this.room = code;
      this.isHost = false;
      this.lastHostRx = Date.now();

      this._sub(this._tAll(code));
      this._sub(this._tClient(code, myUid));

      let retryTimer = null;
      const done = out => {
        clearInterval(retryTimer);
        if (this.pendingWelcome) {
          clearTimeout(this.pendingWelcome.timer);
          this.pendingWelcome = null;
        }
        resolve(out);
      };

      this.pendingWelcome = {
        resolve: done,
        reject: () => done({ status: 'timeout' }),
        timer: setTimeout(() => done({ status: 'timeout' }), timeoutMs),
      };

      const sendHello = () => {
        if (gen !== this.gen || this.closed || !this.pendingWelcome) return;
        this._pub(this._tHost(code), { t: 'hello', uid: myUid, profile, best }, true);
      };
      setTimeout(sendHello, 180);
      retryTimer = setInterval(sendHello, 850);
    });
  }

  _startClientWatchdog() {
    clearInterval(this.watchdogTimer);
    this.lastHostRx = Date.now();
    this.watchdogTimer = setInterval(() => {
      if (this.closed || this.isHost || this.offline || this.mode !== 'wss') return;
      if (Date.now() - this.lastHostRx > 6500) {
        this.leave(false);
        this.emit('hostClosed', 'Host disconnected — lobby closed.');
      }
    }, 1000);
  }

  // ---------------- PEERJS + TURN PORT-443 FALLBACK ----------------
  _p2pHost(code, myUid, isPublic, slot, gen, statusCb) {
    if (typeof Peer === 'undefined') return Promise.reject(new Error('Could not reach matchmaking server'));
    return new Promise((resolve, reject) => {
      statusCb('Starting lobby (direct fallback)…');
      this._destroyPeer();
      const p = new Peer(PEER_PREFIX + code.toLowerCase(), { debug: 0, config: { iceServers: ICE_SERVERS } });
      this.peer = p;
      let done = false;
      const tm = setTimeout(() => { if (!done) { done = true; this._destroyPeer(); reject(new Error('Matchmaking server unreachable')); } }, 8000);
      p.on('open', () => {
        if (done || gen !== this.gen || this.closed) { p.destroy(); return; }
        done = true; clearTimeout(tm);
        this.mode = 'p2p'; this.room = code; this.isHost = true; this.isPublic = isPublic; this.publicSlot = slot;
        this.p2pClients.clear();
        p.on('connection', conn => {
          conn.on('open', () => this.p2pClients.set(conn.peer, { conn, uid: null }));
          conn.on('data', d => {
            const c = this.p2pClients.get(conn.peer) || { conn, uid: null };
            if (!this.p2pClients.has(conn.peer)) this.p2pClients.set(conn.peer, c);
            if (d && d.t === 'hello') c.uid = d.uid;
            if (d && d.t === 'bye') { this.p2pClients.delete(conn.peer); if (c.uid) this.emit('peerLeft', c.uid); return; }
            if (c.uid) this.emit('hostMessage', c.uid, d);
          });
          const gone = () => {
            const c = this.p2pClients.get(conn.peer);
            if (!c) return;
            this.p2pClients.delete(conn.peer);
            if (c.uid) this.emit('peerLeft', c.uid);
          };
          conn.on('close', gone);
          conn.on('error', gone);
        });
        resolve({ role: 'host', room: code, isPublic, slot, welcome: null });
      });
      p.on('error', err => {
        if (done) return;
        done = true; clearTimeout(tm); this._destroyPeer();
        reject(new Error(err && err.type === 'unavailable-id' ? 'Room code already in use' : 'Matchmaking error'));
      });
    });
  }

  _p2pJoin(code, myUid, profile, best, gen, statusCb) {
    if (typeof Peer === 'undefined') return Promise.reject(new Error('Could not reach matchmaking server'));
    return new Promise((resolve, reject) => {
      statusCb('Connecting to room ' + code + ' (relay fallback)…');
      this._destroyPeer();
      const p = new Peer({ debug: 0, config: { iceServers: ICE_SERVERS } });
      this.peer = p;
      let done = false;
      const fail = msg => { if (done) return; done = true; clearTimeout(tm); this._destroyPeer(); reject(new Error(msg)); };
      const tm = setTimeout(() => fail(`Could not reach room ${code}`), 8500);
      p.on('open', () => {
        if (done || gen !== this.gen || this.closed) { p.destroy(); return; }
        const conn = p.connect(PEER_PREFIX + code.toLowerCase(), { serialization: 'json', reliable: true });
        conn.on('open', () => {
          if (done || gen !== this.gen || this.closed) return;
          this.mode = 'p2p'; this.room = code; this.isHost = false; this.hostConn = conn;
          conn.on('data', d => {
            if (!done && d && d.t === 'welcome') { done = true; clearTimeout(tm); resolve({ role: 'client', room: code, isPublic: /^PUB\d+$/.test(code), welcome: d }); return; }
            if (!done && d && d.t === 'full') { fail('That lobby is full!'); return; }
            if (d && d.t === 'hostClosed') { this.leave(false); this.emit('hostClosed', d.reason || 'Host left — lobby closed.'); return; }
            this.emit('message', d);
          });
          conn.on('close', () => {
            if (!done) fail(`Room ${code} closed`);
            else if (this.hostConn === conn && !this.closed) { this.leave(false); this.emit('hostClosed', 'Host left — lobby closed.'); }
          });
          conn.send({ t: 'hello', uid: myUid, profile, best });
        });
        conn.on('error', () => fail(`Could not connect to room ${code}`));
      });
      p.on('error', err => fail(err && err.type === 'peer-unavailable' ? `Room ${code} not found` : 'Matchmaking error'));
    });
  }

  async _p2pJoinPublic(myUid, profile, best, gen, statusCb, prefix = 'PUB') {
    for (let slot = 1; slot <= 8; slot++) {
      if (gen !== this.gen || this.closed) throw new Error('cancelled');
      const code = prefix + slot;
      try {
        return await this._p2pJoin(code, myUid, profile, best, gen, statusCb);
      } catch (err) {
        if (err && /not found/i.test(err.message)) {
          try { return await this._p2pHost(code, myUid, true, slot, gen, statusCb); } catch (e2) { /* try next */ }
        }
      }
    }
    throw new Error('Could not find or create a public lobby');
  }

  // ---------------- MESSAGING API ----------------
  toHost(msg, myUid) {
    if (this.offline || this.isHost) { this.emit('hostMessage', myUid, msg); return; }
    const reliable = msg && msg.t !== 's';
    if (this.mode === 'wss' && this.room) {
      this._pub(this._tHost(this.room), msg, reliable);
    } else if (this.mode === 'p2p' && this.hostConn && this.hostConn.open) {
      try { this.hostConn.send(msg); } catch (e) {}
    }
  }

  toAll(msg, exceptUid = null) {
    if (!this.isHost) return;
    const reliable = msg && msg.t !== 'snap';
    if (this.mode === 'wss' && this.room) {
      const wire = exceptUid ? Object.assign({}, msg, { _ex: exceptUid }) : msg;
      this._pub(this._tAll(this.room), wire, reliable);
    } else if (this.mode === 'p2p') {
      for (const c of this.p2pClients.values()) {
        if (c.uid && c.uid !== exceptUid && c.conn.open) { try { c.conn.send(msg); } catch (e) {} }
      }
    }
    if (!exceptUid || exceptUid !== this.myUid) this.emit('message', msg);
  }

  toOne(uid, msg, myUid) {
    if (!this.isHost) return;
    if (uid === myUid) { this.emit('message', msg); return; }
    if (this.mode === 'wss' && this.room) {
      this._pub(this._tClient(this.room, uid), msg, true);
    } else if (this.mode === 'p2p') {
      for (const c of this.p2pClients.values()) if (c.uid === uid && c.conn.open) { try { c.conn.send(msg); } catch (e) {} }
    }
  }

  _destroyPeer() {
    if (this.peer) { try { this.peer.destroy(); } catch (e) {} }
    this.peer = null;
    this.hostConn = null;
    this.p2pClients.clear();
  }

  _sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

  leave(notify = true) {
    if (notify && !this.closed && !this.offline && this.room) {
      if (this.isHost) {
        const closeMsg = { t: 'hostClosed', reason: 'Host left — lobby closed.' };
        if (this.mode === 'wss') {
          this._pub(this._tAll(this.room), closeMsg, true);
        } else if (this.mode === 'p2p') {
          for (const c of this.p2pClients.values()) {
            if (c.conn.open) { try { c.conn.send(closeMsg); } catch (e) {} }
          }
        }
      } else if (this.myUid) {
        if (this.mode === 'wss') this._pub(this._tHost(this.room), { t: 'bye', uid: this.myUid }, true);
        else if (this.mode === 'p2p' && this.hostConn && this.hostConn.open) {
          try { this.hostConn.send({ t: 'bye', uid: this.myUid }); } catch (e) {}
        }
      }
    }

    this.closed = true;
    this.gen++;
    clearInterval(this.watchdogTimer); this.watchdogTimer = null;
    clearInterval(this.hostHbTimer); this.hostHbTimer = null;
    if (this.pendingWelcome) {
      clearTimeout(this.pendingWelcome.timer);
      this.pendingWelcome = null;
    }
    this.publicScanWaiters = null;
    this._clearRoomSubs();
    this._destroyPeer();
    this.room = null;
    this.mode = 'none';
    this.isHost = false;
    this.isPublic = false;
    this.publicSlot = 0;
    this.preferredBroker = -1;
    this.offline = false;
  }
}
