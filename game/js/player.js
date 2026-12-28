import * as THREE from 'three';
import { sfx } from './audio.js';
import { ROCKET_BODY_ID } from './level.js';

export const PLAYER_R = 0.62;
export const HOOK_RANGE = 30;
export const HOOK_RANGE_MAX = 45;
export const HOOK_RANGE_MAX_SPEED = 80;
const GRAVITY = 33;

export function getHookRange(speed, maxReach = HOOK_RANGE_MAX, maxSpeed = HOOK_RANGE_MAX_SPEED) {
  const t = Math.max(0, Math.min(1, (speed || 0) / Math.max(1, maxSpeed)));
  return Math.min(maxReach, HOOK_RANGE + t * Math.max(0, maxReach - HOOK_RANGE));
}
const HOOK_SPEED = 205;
const WALK = 12;
const REEL_ACCEL = 42;
const MAX_SPEED = 105;

const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _tmp = new THREE.Vector3(), _bvel = new THREE.Vector3();

function makeHook() {
  return {
    state: 'idle',
    tip: new THREE.Vector3(),
    dir: new THREE.Vector3(),
    normal: new THREE.Vector3(0, 1, 0),
    len: 0,
    travel: 0,
    maxRange: HOOK_RANGE,
    targetUid: null,
    bodyId: null,
    holdId: 0,
    localOffset: new THREE.Vector3(),
  };
}

export class LocalPlayer {
  constructor(world) {
    this.world = world;
    this.maxSpeed = MAX_SPEED;
    this.maxReach = HOOK_RANGE_MAX;
    this.reachMaxSpeed = HOOK_RANGE_MAX_SPEED;
    this.pos = new THREE.Vector3(0, 1.8, 0);
    this.vel = new THREE.Vector3();
    this.prev = new THREE.Vector3();
    this.hooks = [makeHook(), makeHook()];
    this.grounded = false;
    this.worldAnchored = false;
    this.frozen = false;
    this.jumpCD = 0;
    this.lastYoinkBy = null; // { uid, t }
    this.grabbers = new Set();
    this.bonkCD = 0;
    this.prevRocketHands = 0;
    this.myUid = '';
    this.events = [];
  }

  teleport(p) {
    this.pos.copy(p); this.prev.copy(p); this.vel.set(0, 0, 0);
    this.prevRocketHands = 0;
    this.releaseAll();
  }

  releaseAll() {
    for (const h of this.hooks) {
      h.state = 'idle'; h.targetUid = null; h.bodyId = null; h.holdId = 0;
    }
    this.prevRocketHands = 0;
  }

  get reach() {
    return getHookRange(this.vel.length(), this.maxReach || HOOK_RANGE_MAX, this.reachMaxSpeed || HOOK_RANGE_MAX_SPEED);
  }

  // origin: shoulder world pos (or player pos); aim: { point, uid, dir }
  fire(i, aim, origin = null) {
    if (this.frozen) return;
    const h = this.hooks[i];
    const start = origin || this.pos;
    h.tip.copy(start);
    if (aim.point) h.dir.copy(aim.point).sub(start).normalize();
    else h.dir.copy(aim.dir);
    h.state = 'fly'; h.travel = 0; h.maxRange = this.reach; h.targetUid = null; h.bodyId = null; h.holdId = 0;
    h.normal.set(0, 1, 0);
    sfx.shoot();
  }

  release(i) {
    const h = this.hooks[i];
    if (h.state === 'fly' || h.state === 'att') {
      if (h.state === 'att') sfx.release();
      h.state = 'ret'; h.targetUid = null; h.bodyId = null; h.holdId = 0;
    }
  }

  anyAttached() { return this.hooks[0].state === 'att' || this.hooks[1].state === 'att'; }
  isWorldAnchored() { return this.hooks.some(h => h.state === 'att' && !h.targetUid); }
  getAnchorTier(grounded, worldAnchored) { return worldAnchored ? 3 : (grounded ? 2 : 1); }

  constrain(anchor, len, k, anchorVel = null) {
    _v.copy(this.pos).sub(anchor);
    const d = _v.length();
    if (d <= len || d < 1e-6) return;
    _n.copy(_v).divideScalar(d);
    this.pos.addScaledVector(_n, -(d - len) * k);
    const rvx = this.vel.x - (anchorVel ? anchorVel.x : 0);
    const rvy = this.vel.y - (anchorVel ? anchorVel.y : 0);
    const rvz = this.vel.z - (anchorVel ? anchorVel.z : 0);
    const vr = rvx * _n.x + rvy * _n.y + rvz * _n.z;
    if (vr > 0) this.vel.addScaledVector(_n, -vr * k);
  }

  // Jitter-resistant, loop-free moving-peer tether constraint:
  // Carries 100% of anchorVel (e.g. a rock-swinging peer's trajectory) while strongly
  // damping & capping RELATIVE orbital speed so lagged network updates can NEVER whip wildly!
  constrainToPeer(anchor, len, anchorVel, dt, posRate = 18, relDamp = 3.2, maxRelSpeed = 20) {
    const avx = anchorVel ? anchorVel.x : 0;
    const avy = anchorVel ? anchorVel.y : 0;
    const avz = anchorVel ? anchorVel.z : 0;
    _v.copy(this.pos).sub(anchor);
    const d = _v.length();
    if (d < 1e-6) return;
    _n.copy(_v).divideScalar(d);

    // Smooth relative-velocity damping near/beyond taut length kills delay-induced orbital spin
    // while carrying the anchor's full forward rock-swing momentum!
    if (d > len * 0.86) {
      const dk = 1 - Math.exp(-relDamp * dt);
      this.vel.x += (avx - this.vel.x) * dk;
      this.vel.y += (avy - this.vel.y) * dk;
      this.vel.z += (avz - this.vel.z) * dk;
    }

    if (d > len) {
      const stretch = d - len;
      // Low-pass filtered position pull absorbs 12Hz snapshot steps without energy injection
      const pk = Math.min(0.42, posRate * dt);
      this.pos.addScaledVector(_n, -stretch * pk);
      // Firm outer leash if stretched far past arm length (e.g. fast rock-swinger taking off)
      if (stretch > 3.0) {
        this.pos.addScaledVector(_n, -(stretch - 3.0) * 0.52);
      }
      const rvx = this.vel.x - avx;
      const rvy = this.vel.y - avy;
      const rvz = this.vel.z - avz;
      const vr = rvx * _n.x + rvy * _n.y + rvz * _n.z;
      if (vr > 0) this.vel.addScaledVector(_n, -vr * 0.88);
    }

    // Hard cap on RELATIVE speed around the peer once tether engages -> wild whipping is impossible!
    if (d > len * 0.72) {
      const rvx = this.vel.x - avx;
      const rvy = this.vel.y - avy;
      const rvz = this.vel.z - avz;
      const relSp = Math.hypot(rvx, rvy, rvz);
      if (relSp > maxRelSpeed) {
        const s = maxRelSpeed / relSp;
        this.vel.set(avx + rvx * s, avy + rvy * s, avz + rvz * s);
      }
    }
  }

  // ctl: { move: Vector3 world-space (y=0), jump, reel, slack }
  // others: [{ uid, pos, vel, grounded, worldAnchored }]   pulls: [{ uid, anchor, vel, len, grounded, worldAnchored }]
  step(dt, ctl, others, pulls, myUid = this.myUid) {
    this.jumpCD -= dt; this.bonkCD -= dt;
    const selfUid = String(myUid || this.myUid || '');

    // Step persistent Secret Rocket synchronously inside fixed 120Hz physics loop!
    const wasHoldingRocket = this.hooks.some(h => h.state === 'att' && h.bodyId === ROCKET_BODY_ID);
    const rkEv = this.world.stepRocket(dt);
    if (rkEv) {
      if (rkEv.type === 'countdown') {
        this.events.push({ type: 'rocketCountdown', num: rkEv.num, point: rkEv.pos, holding: wasHoldingRocket });
      } else if (rkEv.type === 'launch') {
        if (wasHoldingRocket) {
          this.vel.z = Math.max(this.vel.z, 22);
        }
        this.events.push({ type: 'rocketLaunch', point: rkEv.pos, holding: wasHoldingRocket });
      } else if (rkEv.type === 'warn') {
        this.events.push({ type: 'rocketWarn', panic: rkEv.panic, holding: wasHoldingRocket });
      } else if (rkEv.type === 'explode') {
        for (const h of this.hooks) {
          if (h.bodyId === ROCKET_BODY_ID) {
            h.state = 'ret';
            h.bodyId = null;
          }
        }
        if (wasHoldingRocket) {
          // Preserve full supersonic forward momentum after explosion so riders fly into Neon Twilight!
          this.vel.z = Math.max(this.vel.z, rkEv.vel.z * 0.94);
          this.vel.y = Math.max(this.vel.y + 4.0, 6.5);
        }
        this.events.push({ type: 'rocketExplode', point: rkEv.pos, wasHolding: wasHoldingRocket });
      }
    }

    // ----- stretchy arms in flight / attached / retracting -----
    const curReach = this.reach;
    const isFlyingRocket = !!(this.world.rocket && this.world.rocket.state === 'flying');
    const holdingFlyingRocket = isFlyingRocket && this.hooks.some(hk => hk.state === 'att' && hk.bodyId === ROCKET_BODY_ID);
    for (let hi = 0; hi < this.hooks.length; hi++) {
      const h = this.hooks[hi];
      if (h.state === 'fly') {
        const range = Math.max(h.maxRange || HOOK_RANGE, curReach);
        const step = HOOK_SPEED * dt;
        // Player hit test (ray vs sphere)
        let best = step, hitUid = null;
        for (const o of others) {
          _v.copy(o.pos).sub(h.tip);
          const tca = _v.dot(h.dir);
          if (tca < -1.3) continue;
          const d2 = _v.lengthSq() - tca * tca;
          const R = 1.45;
          if (d2 > R * R) continue;
          const t = Math.max(0, tca - Math.sqrt(R * R - d2));
          if (t < best) { best = t; hitUid = o.uid; }
        }
        const hit = this.world.raycast(h.tip, h.dir, best);
        if (hit) {
          if (hit.kind === 'hazard') {
            // Hazards cannot be grabbed — recoil cleanly with crimson sparks!
            h.tip.copy(hit.point);
            h.state = 'ret';
            h.targetUid = null; h.bodyId = null; h.holdId = 0;
            sfx.hazardBounce();
            this.events.push({ type: 'hazardGrab', point: hit.point.clone(), normal: hit.normal.clone() });
          } else if (holdingFlyingRocket && hit.bodyId !== ROCKET_BODY_ID) {
            // Rocket thrust yanks any island-grabbing arm clean off so you ALWAYS stay with the rocket!
            h.tip.copy(hit.point);
            h.normal.copy(hit.normal);
            h.state = 'ret';
            h.targetUid = null; h.bodyId = null; h.holdId = 0;
            sfx.armBreak();
            this.events.push({ type: 'armBreak', point: hit.point.clone(), normal: hit.normal.clone() });
          } else {
            h.tip.copy(hit.point);
            h.normal.copy(hit.normal);
            h.state = 'att';
            h.targetUid = null;
            h.bodyId = hit.bodyId || null;
            h.holdId = hit.holdId || 0;
            if (hit.bodyId && hit.localOffset) h.localOffset.copy(hit.localOffset);
            // Lock arm at exact hit length (up to dynamic speed-scaled reach: 30m -> 45m at 80 m/s)
            h.len = Math.min(range, Math.max(1.8, this.pos.distanceTo(h.tip)));
            sfx.attach();
            this.events.push({ type: 'attach', point: h.tip.clone(), normal: h.normal.clone(), moving: !!h.bodyId, holdId: h.holdId, arm: hi });
          }
        } else if (hitUid) {
          const o = others.find(x => x.uid === hitUid);
          h.tip.copy(o.pos);
          h.normal.copy(this.pos).sub(o.pos).normalize();
          h.state = 'att'; h.targetUid = hitUid; h.bodyId = null; h.holdId = 0;
          h.len = Math.max(2.0, this.pos.distanceTo(h.tip));
          sfx.yoink();
          this.events.push({ type: 'yoink', target: hitUid, point: h.tip.clone() });
        } else {
          h.tip.addScaledVector(h.dir, step);
          h.travel += step;
          if (h.travel >= range || this.pos.distanceTo(h.tip) >= range) { h.state = 'ret'; sfx.miss(); }
        }
      } else if (h.state === 'ret') {
        _v.copy(this.pos).sub(h.tip);
        const d = _v.length();
        const s = 290 * dt;
        if (d < s + 0.7) h.state = 'idle';
        else h.tip.addScaledVector(_v, s / d);
      } else if (h.state === 'att') {
        if (h.targetUid) {
          const o = others.find(x => x.uid === h.targetUid);
          if (!o || o.pos.distanceTo(h.tip) > 28) { h.state = 'ret'; h.targetUid = null; }
          else h.tip.copy(o.pos);
        } else if (h.bodyId) {
          // Track moving platform / orbiting boulder seamlessly!
          const live = this.world.getBodyPoint(h.bodyId, h.localOffset, _tmp);
          if (live) h.tip.copy(live);
          else { h.state = 'ret'; h.bodyId = null; }
        }
      }
    }

    // ----- Secret Rocket 1-hand countdown trigger & multiplayer group ride! -----
    let rocketHands = 0;
    for (const h of this.hooks) {
      if (h.state === 'att' && h.bodyId === ROCKET_BODY_ID) rocketHands++;
    }
    if (this.world.rocket) {
      this.world.rocket.handsHeld = rocketHands;
      if (this.world.rocket.state === 'docked' && rocketHands >= 1) {
        if (this.world.startRocketCountdown()) {
          this.events.push({ type: 'rocketCountdownStart', point: this.world.rocket.pos.clone() });
        }
      }
    }
    this.prevRocketHands = rocketHands;
    const ridingRocket = !!(this.world.rocket && this.world.rocket.state === 'flying' && rocketHands >= 1);
    if (ridingRocket) {
      // Force any non-rocket arm (island / rock / player) to snap off so the player ALWAYS stays with the rocket!
      for (const h of this.hooks) {
        if (h.state === 'att' && h.bodyId !== ROCKET_BODY_ID) {
          const snapPt = h.tip.clone();
          const snapN = h.normal.clone();
          h.state = 'ret';
          h.bodyId = null;
          h.targetUid = null;
          h.holdId = 0;
          sfx.armBreak();
          this.events.push({ type: 'armBreak', point: snapPt, normal: snapN });
        }
      }
    }

    // ----- grabbed by other players (clean tether, NO disruptive launch impulse!) -----
    const now = performance.now();
    for (const p of pulls) {
      if (!this.grabbers.has(p.uid)) {
        this.grabbers.add(p.uid);
        this.lastYoinkBy = { uid: p.uid, t: now };
        sfx.yoinked();
        this.events.push({ type: 'yoinked', by: p.uid });
      } else if (this.lastYoinkBy && this.lastYoinkBy.uid === p.uid) this.lastYoinkBy.t = now;
    }
    for (const g of [...this.grabbers]) if (!pulls.some(p => p.uid === g)) this.grabbers.delete(g);

    if (this.frozen) {
      this.vel.set(0, 0, 0);
      this.grounded = true;
      this.releaseAll();
      return;
    }

    // ----- movement & anchor-tier classification -----
    const worldAnchored = this.isWorldAnchored();
    this.worldAnchored = worldAnchored;
    const myTier = this.getAnchorTier(this.grounded, worldAnchored);
    const attached = this.anyAttached();

    // Check if grounded holder is actively towing another grounded player (slight playful weight!)
    let towingGrounded = false;
    if (this.grounded && !worldAnchored) {
      for (const h of this.hooks) {
        if (h.state === 'att' && h.targetUid) {
          const o = others.find(x => x.uid === h.targetUid);
          if (o && o.grounded && this.pos.distanceTo(o.pos) >= h.len - 0.25) towingGrounded = true;
        }
      }
    }

    if (this.grounded) {
      // Players CAN always walk cleanly on land (even while holding a player or grabbing a rock before stepping off!)
      const walkSpd = towingGrounded ? WALK * 0.76 : (worldAnchored ? WALK * 0.90 : WALK);
      const k = Math.min(1, (worldAnchored ? 10 : 14) * dt);
      this.vel.x += (ctl.move.x * walkSpd - this.vel.x) * k;
      this.vel.z += (ctl.move.z * walkSpd - this.vel.z) * k;
      if (ctl.jump && this.jumpCD <= 0) {
        this.vel.y = 14.5; this.grounded = false; this.jumpCD = 0.28; sfx.jump();
      }
    } else {
      // Responsive swing pumping & air steering
      const air = (attached || pulls.length > 0) ? 22 : 12;
      this.vel.x += ctl.move.x * air * dt;
      this.vel.z += ctl.move.z * air * dt;
    }
    this.vel.y -= GRAVITY * dt;

    // Optional manual reel (Space/Reel) or let-out (Shift); otherwise arm STAYS at exact hit length!
    for (const h of this.hooks) {
      if (h.state !== 'att') continue;
      const d = this.pos.distanceTo(h.tip);
      if (ridingRocket && h.bodyId === ROCKET_BODY_ID && h.len > 9.5) {
        h.len = Math.max(9.5, h.len - 14 * dt);
      }
      if (ctl.reel) {
        _v.copy(h.tip).sub(this.pos).divideScalar(Math.max(d, 0.001));
        this.vel.addScaledVector(_v, REEL_ACCEL * dt * (h.targetUid ? 0.45 : 1));
        const minLen = h.targetUid ? 2.4 : 1.8;
        h.len = Math.max(minLen, Math.min(h.len, d));
      } else if (ctl.slack) {
        const slackMax = Math.max(h.len, curReach);
        h.len = Math.min(slackMax, h.len + 18 * dt);
      }
    }

    // Gentle aerodynamic slipstream assist while holding the flying rocket
    if (ridingRocket) {
      const slipK = 1 - Math.exp(-2.4 * dt);
      this.vel.lerp(this.world.rocket.vel, slipK);
    }

    // Collect unified player-to-player tether links (both outgoing grabs & incoming pulls)
    // and classify each link by Anchor Tier (3 = Rock/World, 2 = Grounded, 1 = Airborne)!
    const playerTethers = [];
    const seenTetherUids = new Set();
    for (const h of this.hooks) {
      if (h.state !== 'att' || !h.targetUid) continue;
      const o = others.find(x => x.uid === h.targetUid);
      if (!o) continue;
      seenTetherUids.add(o.uid);
      playerTethers.push({
        uid: o.uid, pos: o.pos, vel: o.vel, len: h.len,
        otherTier: this.getAnchorTier(!!o.grounded, !!o.worldAnchored),
        isHolder: true, isMutual: pulls.some(p => p.uid === o.uid),
      });
    }
    for (const p of pulls) {
      if (seenTetherUids.has(p.uid)) continue;
      playerTethers.push({
        uid: p.uid, pos: p.anchor, vel: p.vel || null, len: p.len,
        otherTier: this.getAnchorTier(!!p.grounded, !!p.worldAnchored),
        isHolder: false, isMutual: false,
      });
    }

    // Pre-step continuous forces ONLY for ground-to-ground tugging & passive velocity matching.
    // STRICT ZERO-LOOP RULE: higher-tier anchors NEVER receive lagged position springs from lower-tier danglers!
    for (const t of playerTethers) {
      if (myTier === 2 && t.otherTier === 2) {
        // BOTH ON LAND: held player gets slowly, calmly tugged across the ground behind walking holder!
        // If mutual grab on land, deterministic UID tie-break prevents mutual tug oscillation.
        const shouldBeTugged = !t.isHolder || (t.isMutual && selfUid > String(t.uid));
        if (shouldBeTugged) {
          _v.copy(t.pos).sub(this.pos);
          _v.y = 0;
          const d = _v.length();
          if (d > t.len && d > 1e-4) {
            _n.copy(_v).divideScalar(d);
            const stretch = d - t.len;
            const maxTug = t.isMutual ? 4.5 : 7.6;
            const tugSpeed = Math.min(maxTug, 2.5 + stretch * 2.1);
            const curAlong = this.vel.x * _n.x + this.vel.z * _n.z;
            if (curAlong < tugSpeed) {
              const boost = Math.min(tugSpeed - curAlong, (15 + stretch * 8) * dt);
              this.vel.x += _n.x * boost;
              this.vel.z += _n.z * boost;
            }
          }
        }
      } else if (myTier === 1 && t.otherTier === 1) {
        // BOTH FREE-FALLING IN MID-AIR:
        // Strictly asymmetric leader/follower role kills 100% of delay-induced orbital spin torque!
        const isFollower = t.isMutual ? (selfUid > String(t.uid)) : t.isHolder;
        if (!isFollower && t.vel) {
          // Passive leader: pure velocity matching only (ZERO lagged position pull -> 0.0 feedback gain!)
          const d = this.pos.distanceTo(t.pos);
          if (d > t.len * 0.92) {
            this.vel.lerp(t.vel, 1 - Math.exp(-1.6 * dt));
          }
        }
      }
      // Note: myTier > otherTier (grounded/rock anchor) & 3 vs 3 (both rock-anchored) apply ZERO peer force!
    }

    this.prev.copy(this.pos);
    this.pos.addScaledVector(this.vel, dt);

    // 1) World / rock / moving-platform / rocket hooks ALWAYS act as crisp rigid anchors (3 iterations, k=1.0).
    for (let it = 0; it < 3; it++) {
      for (const h of this.hooks) {
        if (h.state !== 'att' || h.targetUid) continue;
        const bvel = h.bodyId ? this.world.getBodyVel(h.bodyId, _bvel) : null;
        this.constrain(h.tip, h.len, 1.0, bvel);
      }
    }

    // 2) Player-to-player tether constraints (single clean low-pass pass per substep -> ZERO jitter whip!):
    for (const t of playerTethers) {
      if (myTier < t.otherTier) {
        // Other player is my anchor (grounded Tier 2 or rock-swinging Tier 3):
        // Smoothly carry 100% of their velocity while clamping local swing speed so network jitter never whips!
        this.constrainToPeer(t.pos, t.len, t.vel, dt, 18, 3.0, 20);
      } else if (myTier === 1 && t.otherTier === 1) {
        // Equal-tier mid-air: ONLY the single designated follower applies a gentle damped leash!
        const isFollower = t.isMutual ? (selfUid > String(t.uid)) : t.isHolder;
        if (isFollower) {
          this.constrainToPeer(t.pos, t.len, t.vel, dt, 11, 3.6, 15);
        }
      } else if (myTier === 2 && t.otherTier === 2 && !t.isHolder) {
        // Soft horizontal outer leash for grounded held player so arm doesn't stretch forever if holder runs fast
        _v.copy(this.pos).sub(t.pos);
        _v.y = 0;
        const d = _v.length();
        const maxD = t.len + 3.4;
        if (d > maxD && d > 1e-4) {
          _n.copy(_v).divideScalar(d);
          this.pos.addScaledVector(_n, -(d - maxD) * Math.min(0.28, 12 * dt));
        }
      }
    }

    // Player-to-player bump (non-bouncy gentle separation when tethered so chain swings never ricochet!)
    for (const o of others) {
      _v.copy(this.pos).sub(o.pos);
      const d = _v.length(), R2 = PLAYER_R * 2;
      if (d < R2 && d > 1e-4) {
        _n.copy(_v).divideScalar(d);
        const isTethered = playerTethers.some(t => t.uid === o.uid);
        this.pos.addScaledVector(_n, (R2 - d) * (isTethered ? 0.25 : 0.6));
        const vrel = this.vel.dot(_n) - o.vel.dot(_n);
        if (vrel < 0) {
          this.vel.addScaledVector(_n, -vrel * (isTethered ? 0.35 : 1.05));
          if (!isTethered && -vrel > 12 && this.bonkCD <= 0) {
            this.bonkCD = 0.4;
            sfx.bonk();
            this.events.push({ type: 'bonk', with: o.uid, speed: -vrel });
          }
        }
      }
    }

    // World collision (blocks, boulders, moving platforms & hazard traps!)
    const preCollideSpd = this.vel.length();
    const res = this.world.collideSphere(this.pos, this.vel, PLAYER_R);
    const postCollideSpd = this.vel.length();
    if (preCollideSpd >= 60 && postCollideSpd <= 5.5 && !res.bounce && !res.hazard) {
      this.events.push({ type: 'deadHalt', peak: preCollideSpd, point: this.pos.clone() });
    }
    if (res.hazard) {
      this.events.push({ type: 'hazardHit', point: this.pos.clone() });
    }
    if (res.onScenic) {
      this.events.push({ type: 'landScenic', point: this.pos.clone() });
    }
    if (res.carryVel && res.grounded && !attached) {
      this.pos.addScaledVector(res.carryVel, dt);
    }
    if (res.bounce) { sfx.boing(); this.events.push({ type: 'boing', point: this.pos.clone() }); }
    if (res.grounded && !this.grounded && res.impact > 12) {
      sfx.land(Math.min(1, res.impact / 38));
      this.events.push({ type: 'land', impact: res.impact });
    } else if (res.impact > 24) {
      this.events.push({ type: 'land', impact: res.impact });
    }
    this.grounded = res.grounded;

    const cap = this.maxSpeed || MAX_SPEED;
    const sp = this.vel.length();
    if (sp > cap) this.vel.multiplyScalar(cap / sp);
  }

  netState(yaw, dist, best) {
    const r = v => Math.round(v * 100) / 100;
    const codes = { idle: 0, fly: 1, att: 2, ret: 3 };
    return {
      p: [r(this.pos.x), r(this.pos.y), r(this.pos.z)],
      v: [r(this.vel.x), r(this.vel.y), r(this.vel.z)],
      y: r(yaw),
      h: this.hooks.map(h => [
        codes[h.state], r(h.tip.x), r(h.tip.y), r(h.tip.z), r(h.len), h.targetUid || 0,
        r(h.normal.x), r(h.normal.y), r(h.normal.z), h.holdId || 0,
      ]),
      d: Math.floor(dist),
      b: Math.floor(best),
      g: this.grounded ? 1 : 0,
      a: this.worldAnchored ? 1 : 0,
      f: this.frozen ? 1 : 0,
    };
  }
}
