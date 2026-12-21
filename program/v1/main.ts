/**
 * Sky Courier: Ring Run
 * A small canvas flight game written in TypeScript.
 *
 * Fly the courier plane through golden rings to score.
 * Dodge storm clouds and mountain peaks. One hit ends the run.
 *
 * Controls:
 *   Hold SPACE / mouse / touch  -> climb
 *   Release                     -> descend
 *   UP / DOWN arrows            -> fine control
 *   ENTER or click              -> start / restart
 */

type GameState = "ready" | "playing" | "over";

interface Ring {
  x: number;
  y: number;
  r: number;
  passed: boolean;
  pulse: number;
}

interface Obstacle {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: "storm" | "peak" | "bird";
  flap: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface CloudPuff {
  x: number;
  y: number;
  s: number;
  speed: number;
  alpha: number;
}

const W = 960;
const H = 540;
const GROUND_H = 46;
const GRAVITY = 1500;
const LIFT = -2600;
const MAX_FALL = 520;
const MAX_RISE = -430;

class Game {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private state: GameState = "ready";
  private lastTime = 0;
  private elapsed = 0;

  // plane
  private px = 200;
  private py = H / 2;
  private vy = 0;
  private angle = 0;
  private propSpin = 0;

  // world
  private speed = 260;
  private distance = 0;
  private score = 0;
  private best = 0;
  private rings: Ring[] = [];
  private obstacles: Obstacle[] = [];
  private particles: Particle[] = [];
  private puffs: CloudPuff[] = [];
  private spawnTimer = 0;
  private ringTimer = 0;

  // input
  private holding = false;
  private keyUp = false;
  private keyDown = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2d context unavailable");
    this.ctx = ctx;
    try {
      this.best = Number(localStorage.getItem("ringrun_best") || 0) || 0;
    } catch {
      this.best = 0;
    }
    this.bindInput();
    for (let i = 0; i < 14; i++) {
      this.puffs.push({
        x: Math.random() * W,
        y: Math.random() * (H - 160),
        s: 0.5 + Math.random() * 1.1,
        speed: 12 + Math.random() * 26,
        alpha: 0.35 + Math.random() * 0.4,
      });
    }
  }

  private bindInput(): void {
    const startHold = (e: Event): void => {
      e.preventDefault();
      if (this.state !== "playing") {
        this.start();
      }
      this.holding = true;
    };
    const endHold = (): void => {
      this.holding = false;
    };
    this.canvas.addEventListener("mousedown", startHold);
    window.addEventListener("mouseup", endHold);
    this.canvas.addEventListener("touchstart", startHold, { passive: false });
    window.addEventListener("touchend", endHold);
    window.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.code === "Space") {
        e.preventDefault();
        if (this.state !== "playing") this.start();
        this.holding = true;
      } else if (e.code === "ArrowUp") {
        this.keyUp = true;
      } else if (e.code === "ArrowDown") {
        this.keyDown = true;
      } else if (e.code === "Enter" && this.state !== "playing") {
        this.start();
      }
    });
    window.addEventListener("keyup", (e: KeyboardEvent) => {
      if (e.code === "Space") this.holding = false;
      if (e.code === "ArrowUp") this.keyUp = false;
      if (e.code === "ArrowDown") this.keyDown = false;
    });
  }

  start(): void {
    this.state = "playing";
    this.py = H / 2;
    this.vy = 0;
    this.angle = 0;
    this.speed = 260;
    this.distance = 0;
    this.score = 0;
    this.elapsed = 0;
    this.rings = [];
    this.obstacles = [];
    this.particles = [];
    this.spawnTimer = 1.1;
    this.ringTimer = 0.4;
  }

  run(): void {
    const loop = (t: number): void => {
      const dt = Math.min(0.033, (t - this.lastTime) / 1000 || 0.016);
      this.lastTime = t;
      this.update(dt);
      this.draw();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  private update(dt: number): void {
    // background always drifts
    for (const p of this.puffs) {
      p.x -= p.speed * dt * (this.state === "playing" ? 1.6 : 1);
      if (p.x < -120) {
        p.x = W + 120;
        p.y = Math.random() * (H - 160);
      }
    }
    this.propSpin += dt * (this.state === "playing" ? 55 : 18);

    if (this.state !== "playing") {
      this.updateParticles(dt);
      return;
    }

    this.elapsed += dt;
    this.distance += this.speed * dt;
    this.speed = 260 + Math.min(240, this.elapsed * 6);

    // plane physics
    let accel = GRAVITY;
    if (this.holding) accel += LIFT;
    if (this.keyUp) accel -= 900;
    if (this.keyDown) accel += 900;
    this.vy += accel * dt;
    this.vy = Math.max(MAX_RISE - 160, Math.min(MAX_FALL, this.vy));
    this.py += this.vy * dt;
    this.angle = Math.max(-0.45, Math.min(0.6, this.vy / 900));

    // ceiling & ground
    if (this.py < 26) {
      this.py = 26;
      this.vy = Math.max(this.vy, 0);
    }
    if (this.py > H - GROUND_H - 16) {
      this.crash();
      return;
    }

    // spawn rings
    this.ringTimer -= dt;
    if (this.ringTimer <= 0) {
      this.ringTimer = 1.5 + Math.random() * 0.9;
      this.rings.push({
        x: W + 60,
        y: 90 + Math.random() * (H - GROUND_H - 180),
        r: 44,
        passed: false,
        pulse: Math.random() * Math.PI * 2,
      });
    }

    // spawn obstacles
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = 1.0 + Math.random() * 1.1;
      const roll = Math.random();
      if (roll < 0.42) {
        this.obstacles.push({
          x: W + 80,
          y: 60 + Math.random() * (H - GROUND_H - 190),
          w: 74,
          h: 52,
          kind: "storm",
          flap: 0,
        });
      } else if (roll < 0.72) {
        const h = 70 + Math.random() * 90;
        this.obstacles.push({
          x: W + 80,
          y: H - GROUND_H - h,
          w: 90,
          h,
          kind: "peak",
          flap: 0,
        });
      } else {
        this.obstacles.push({
          x: W + 80,
          y: 70 + Math.random() * (H - GROUND_H - 220),
          w: 44,
          h: 20,
          kind: "bird",
          flap: Math.random() * Math.PI * 2,
        });
      }
    }

    const dx = this.speed * dt;

    // rings
    for (const r of this.rings) {
      r.x -= dx;
      r.pulse += dt * 3;
      if (!r.passed && r.x < this.px) {
        r.passed = true;
        const d = Math.abs(r.y - this.py);
        if (d < r.r - 6) {
          const centerBonus = d < 14 ? 2 : 0;
          this.score += 10 + centerBonus * 5;
          this.burst(r.x, r.y, "#ffd94d", 16);
        } else {
          this.score += 2; // clipped the ring zone but missed the hole
          this.burst(this.px, this.py, "#ffffff", 5);
        }
      }
    }
    this.rings = this.rings.filter((r) => r.x > -80);

    // obstacles
    for (const o of this.obstacles) {
      o.x -= dx * (o.kind === "bird" ? 1.35 : 1);
      o.flap += dt * 10;
      if (this.hits(o)) {
        this.crash();
        return;
      }
    }
    this.obstacles = this.obstacles.filter((o) => o.x > -120);

    // exhaust trail
    if (Math.random() < 0.6) {
      this.particles.push({
        x: this.px - 30,
        y: this.py + 6,
        vx: -120 - Math.random() * 60,
        vy: (Math.random() - 0.5) * 30,
        life: 0,
        maxLife: 0.5 + Math.random() * 0.3,
        color: "255,255,255",
        size: 3 + Math.random() * 3,
      });
    }
    this.updateParticles(dt);
  }

  private hits(o: Obstacle): boolean {
    // plane hitbox (circle-ish, forgiving)
    const pr = 15;
    if (o.kind === "peak") {
      // triangle: approximate with shrinking width by height
      const topY = o.y;
      const baseY = H - GROUND_H;
      if (this.px + pr < o.x || this.px - pr > o.x + o.w) return false;
      if (this.py + pr < topY) return false;
      const t = Math.max(0, Math.min(1, (this.py - topY) / (baseY - topY)));
      const halfW = (o.w / 2) * t;
      const cx = o.x + o.w / 2;
      return Math.abs(this.px - cx) < halfW + pr * 0.6 && this.py + pr > topY;
    }
    const cx = o.x + o.w / 2;
    const cy = o.y + o.h / 2;
    const rx = o.w / 2 + pr * 0.55;
    const ry = o.h / 2 + pr * 0.55;
    const nx = (this.px - cx) / rx;
    const ny = (this.py - cy) / ry;
    return nx * nx + ny * ny < 1;
  }

  private burst(x: number, y: number, color: string, n: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 190;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.4,
        color,
        size: 2 + Math.random() * 3.5,
      });
    }
  }

  private updateParticles(dt: number): void {
    for (const p of this.particles) {
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 300 * dt;
    }
    this.particles = this.particles.filter((p) => p.life < p.maxLife);
  }

  private crash(): void {
    this.state = "over";
    this.burst(this.px, this.py, "#ff8a5c", 30);
    this.burst(this.px, this.py, "#5c6670", 18);
    if (this.score > this.best) {
      this.best = this.score;
      try {
        localStorage.setItem("ringrun_best", String(this.best));
      } catch {
        /* ignore */
      }
    }
  }

  // ---------- drawing ----------

  private draw(): void {
    const c = this.ctx;
    // sky
    const sky = c.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#7ec8f7");
    sky.addColorStop(0.62, "#bfe6fb");
    sky.addColorStop(1, "#eaf9ff");
    c.fillStyle = sky;
    c.fillRect(0, 0, W, H);

    // sun
    c.fillStyle = "#fff3b0";
    c.beginPath();
    c.arc(W - 110, 78, 34, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "rgba(255,243,176,0.35)";
    c.beginPath();
    c.arc(W - 110, 78, 52, 0, Math.PI * 2);
    c.fill();

    // distant puffs
    for (const p of this.puffs) this.drawCloud(p.x, p.y, p.s, p.alpha);

    // ground
    c.fillStyle = "#8ed081";
    c.fillRect(0, H - GROUND_H, W, GROUND_H);
    c.fillStyle = "#6fb95f";
    c.fillRect(0, H - GROUND_H, W, 8);
    c.fillStyle = "rgba(255,255,255,0.5)";
    const off = -(this.distance % 90);
    for (let x = off; x < W; x += 90) {
      c.fillRect(x, H - GROUND_H + 22, 34, 5);
    }

    for (const r of this.rings) this.drawRing(r);
    for (const o of this.obstacles) this.drawObstacle(o);
    this.drawParticles();
    if (this.state !== "over") this.drawPlane();

    this.drawHud();
    if (this.state === "ready") this.drawReady();
    if (this.state === "over") this.drawOver();
  }

  private drawCloud(x: number, y: number, s: number, alpha: number): void {
    const c = this.ctx;
    c.fillStyle = `rgba(255,255,255,${alpha})`;
    c.beginPath();
    c.arc(x, y, 22 * s, 0, Math.PI * 2);
    c.arc(x + 24 * s, y + 4 * s, 17 * s, 0, Math.PI * 2);
    c.arc(x - 24 * s, y + 5 * s, 15 * s, 0, Math.PI * 2);
    c.arc(x + 2 * s, y - 10 * s, 16 * s, 0, Math.PI * 2);
    c.fill();
  }

  private drawRing(r: Ring): void {
    const c = this.ctx;
    const glow = 0.75 + Math.sin(r.pulse) * 0.25;
    c.save();
    c.strokeStyle = `rgba(255,180,0,${glow})`;
    c.lineWidth = 9;
    c.beginPath();
    c.arc(r.x, r.y, r.r, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = "#ffe89e";
    c.lineWidth = 3.5;
    c.beginPath();
    c.arc(r.x, r.y, r.r, 0, Math.PI * 2);
    c.stroke();
    c.restore();
  }

  private drawObstacle(o: Obstacle): void {
    const c = this.ctx;
    if (o.kind === "storm") {
      c.fillStyle = "#5d6b7a";
      c.beginPath();
      const { x, y, w, h } = o;
      c.arc(x + w * 0.3, y + h * 0.62, w * 0.3, Math.PI, 0);
      c.arc(x + w * 0.62, y + h * 0.5, w * 0.34, Math.PI, 0);
      c.arc(x + w * 0.85, y + h * 0.66, w * 0.22, Math.PI, 0);
      c.rect(x + w * 0.08, y + h * 0.6, w * 0.86, h * 0.3);
      c.fill();
      // lightning bolt
      c.fillStyle = "#ffd94d";
      const bx = x + w * 0.52;
      const by = y + h * 0.82;
      c.beginPath();
      c.moveTo(bx + 7, by);
      c.lineTo(bx - 4, by + 17);
      c.lineTo(bx + 3, by + 17);
      c.lineTo(bx - 6, by + 32);
      c.lineTo(bx + 12, by + 13);
      c.lineTo(bx + 4, by + 13);
      c.closePath();
      c.fill();
    } else if (o.kind === "peak") {
      const baseY = H - GROUND_H;
      c.fillStyle = "#7d8ca3";
      c.beginPath();
      c.moveTo(o.x, baseY);
      c.lineTo(o.x + o.w / 2, o.y);
      c.lineTo(o.x + o.w, baseY);
      c.closePath();
      c.fill();
      c.fillStyle = "#ffffff";
      c.beginPath();
      c.moveTo(o.x + o.w / 2 - 13, o.y + 24);
      c.lineTo(o.x + o.w / 2, o.y);
      c.lineTo(o.x + o.w / 2 + 13, o.y + 24);
      c.lineTo(o.x + o.w / 2 + 4, o.y + 17);
      c.lineTo(o.x + o.w / 2, o.y + 22);
      c.lineTo(o.x + o.w / 2 - 5, o.y + 16);
      c.closePath();
      c.fill();
    } else {
      // bird
      const cx = o.x + o.w / 2;
      const cy = o.y + o.h / 2;
      const flap = Math.sin(o.flap) * 7;
      c.strokeStyle = "#37474f";
      c.lineWidth = 3.4;
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(cx - 16, cy - flap);
      c.quadraticCurveTo(cx - 6, cy + 3, cx, cy);
      c.quadraticCurveTo(cx + 6, cy + 3, cx + 16, cy - flap);
      c.stroke();
      c.fillStyle = "#37474f";
      c.beginPath();
      c.ellipse(cx, cy + 1, 6.5, 4.2, 0, 0, Math.PI * 2);
      c.fill();
    }
  }

  private drawParticles(): void {
    const c = this.ctx;
    for (const p of this.particles) {
      const t = 1 - p.life / p.maxLife;
      if (p.color.startsWith("#")) {
        c.globalAlpha = t;
        c.fillStyle = p.color;
      } else {
        c.globalAlpha = t * 0.7;
        c.fillStyle = `rgb(${p.color})`;
      }
      c.beginPath();
      c.arc(p.x, p.y, p.size * t + 0.6, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
  }

  private drawPlane(): void {
    const c = this.ctx;
    c.save();
    c.translate(this.px, this.py);
    c.rotate(this.angle);

    // tail
    c.fillStyle = "#e05252";
    c.beginPath();
    c.moveTo(-24, -2);
    c.lineTo(-36, -14);
    c.lineTo(-30, 0);
    c.lineTo(-36, 10);
    c.closePath();
    c.fill();

    // body
    const body = c.createLinearGradient(0, -12, 0, 12);
    body.addColorStop(0, "#ffffff");
    body.addColorStop(1, "#cfd8dc");
    c.fillStyle = body;
    c.beginPath();
    c.ellipse(0, 0, 34, 12.5, 0, 0, Math.PI * 2);
    c.fill();

    // stripe
    c.fillStyle = "#e05252";
    c.fillRect(-30, 2.5, 56, 4.5);

    // wing
    c.fillStyle = "#f4b942";
    c.beginPath();
    c.moveTo(-4, 4);
    c.lineTo(10, 4);
    c.lineTo(20, 15);
    c.lineTo(2, 15);
    c.closePath();
    c.fill();

    // cockpit
    c.fillStyle = "#4db2e8";
    c.beginPath();
    c.ellipse(10, -7, 10.5, 6.5, -0.15, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "rgba(255,255,255,0.65)";
    c.beginPath();
    c.ellipse(7, -9, 4.5, 2.6, -0.3, 0, Math.PI * 2);
    c.fill();

    // nose + propeller
    c.fillStyle = "#37474f";
    c.fillRect(31, -3.4, 5.5, 6.8);
    const pa = this.propSpin;
    c.strokeStyle = "rgba(55,71,79,0.85)";
    c.lineWidth = 3.4;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(38, Math.sin(pa) * -13);
    c.lineTo(38, Math.sin(pa + Math.PI) * -13);
    c.stroke();

    c.restore();
  }

  private drawHud(): void {
    const c = this.ctx;
    c.fillStyle = "rgba(23,43,66,0.78)";
    c.beginPath();
    c.roundRect(14, 12, 218, 44, 10);
    c.fill();
    c.fillStyle = "#ffffff";
    c.font = "bold 21px system-ui, sans-serif";
    c.textAlign = "left";
    c.fillText(`Score ${this.score}`, 28, 41);
    c.font = "14px system-ui, sans-serif";
    c.fillStyle = "#cfe8fa";
    c.fillText(`Best ${this.best}`, 140, 41);

    c.fillStyle = "rgba(23,43,66,0.55)";
    c.beginPath();
    c.roundRect(W - 190, 12, 176, 30, 9);
    c.fill();
    c.fillStyle = "#ffffff";
    c.font = "14px system-ui, sans-serif";
    c.textAlign = "right";
    c.fillText(`${Math.round(this.distance)} m`, W - 28, 32);
    c.textAlign = "left";
  }

  private panel(title: string, lines: string[]): void {
    const c = this.ctx;
    c.fillStyle = "rgba(16,34,54,0.72)";
    c.beginPath();
    c.roundRect(W / 2 - 250, H / 2 - 118, 500, 236, 18);
    c.fill();
    c.fillStyle = "#ffffff";
    c.textAlign = "center";
    c.font = "bold 40px system-ui, sans-serif";
    c.fillText(title, W / 2, H / 2 - 52);
    c.font = "18px system-ui, sans-serif";
    c.fillStyle = "#dceefb";
    lines.forEach((line, i) => {
      c.fillText(line, W / 2, H / 2 + 2 + i * 30);
    });
    c.textAlign = "left";
  }

  private drawReady(): void {
    this.panel("Sky Courier: Ring Run", [
      "Hold SPACE / mouse / touch to climb, release to dive",
      "Thread the golden rings: +10, dead-center +10 bonus",
      "Dodge storm clouds, peaks and birds — one hit ends it",
      "Press ENTER or click to take off",
    ]);
  }

  private drawOver(): void {
    this.panel("Flight Over", [
      `Score ${this.score}   ·   Best ${this.best}`,
      `Distance ${Math.round(this.distance)} m`,
      "",
      "Press ENTER or click to fly again",
    ]);
  }
}

function boot(): void {
  const canvas = document.getElementById("game") as HTMLCanvasElement | null;
  if (!canvas) throw new Error("canvas#game not found");
  new Game(canvas).run();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
}
