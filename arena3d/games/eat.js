// DONUT EATING CONTEST (3D, cute animals): picnic in the park, 5 animals behind a long table, each with a tower of
// 12 donuts. CHOMP CHOMP: every donut takes 4 bites and makes the belly rounder (and the eating slower). Story twists:
// SUGAR RUSH (eats twice as fast), HICCUPS and TUMMY ACHE (pause). First to clear the plate wins. ~30 s.
import * as THREE from "three";
import * as K from "./kit.js";
import { cast, ground, trees, balloons, popups, panel } from "./cute.js";

const N = 4, D = 12, BITES = 4, SC = 1.15, SPACE = 1.8, LIFT = 0.32;
const ICING = [0xff8fc8, 0x8a4b2a, 0xfff1d6, 0x9fd8ff, 0xffd23c, 0xc58bff];
let S, pl = [], fx, conf, pop, endT = null, winner = null, places = [], twists = [];

export async function setup({ seed }) {
  S = K.stage({ seed, fov: 52, sky: ["#6fc3ff", "#c8ecff", "#fff4e0"], fog: [0xdff2ff, 25, 70], shadow: 9 });
  ground(S);
  trees(S, 10, 9, 15);
  for (const x of [-4.5, 4.5]) balloons(S, 1, 0.01, 3.4, x, -2.5);
  const bench = new THREE.Mesh(new THREE.BoxGeometry(N * SPACE + 0.6, LIFT, 0.8), K.mat(0xc98a4b)); bench.position.set(0, LIFT / 2, -0.35); bench.castShadow = bench.receiveShadow = true; S.scene.add(bench);
  // long picnic table with a checkered cloth
  const cloth = K.canvasTex(256, 64, (x, w, h) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? "#ff5a6e" : "#ffffff"; x.fillRect(i * 16, j * 16, 16, 16); } });
  cloth.wrapS = cloth.wrapT = THREE.RepeatWrapping; cloth.repeat.set(3, 1);
  const top = new THREE.Mesh(new THREE.BoxGeometry(N * SPACE + 1, 0.12, 1.5), new THREE.MeshStandardMaterial({ map: cloth, roughness: 0.9 }));
  top.position.set(0, 0.85, 0.6); top.castShadow = top.receiveShadow = true; S.scene.add(top);
  for (const x of [-(N * SPACE) / 2, (N * SPACE) / 2]) for (const z of [0.05, 1.15]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.85, 8), K.mat(0xc98a4b)); l.position.set(x, 0.42, z); S.scene.add(l); }
  // banner
  const ban = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.1), new THREE.MeshBasicMaterial({ map: K.canvasTex(600, 110, (x, w, h) => { x.fillStyle = "#ffd23c"; x.fillRect(0, 0, w, h);
    x.fillStyle = "#c2185b"; x.font = "bold 70px Arial"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("DONUT CONTEST", w / 2, h / 2 + 4); }), side: THREE.DoubleSide }));
  ban.position.set(0, 3.9, -1.8); S.scene.add(ban);
  for (const x of [-3.1, 3.1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4, 8), K.mat(0xffffff)); p.position.set(x, 2, -1.8); S.scene.add(p); }
  fx = K.particles(S, 500, 0.12, 0xd9a066, false);
  conf = K.particles(S, 500, 0.3, 0xffd23c, false);
  pop = popups(S);
  await K.font();
  pl = cast(S, N, SC);
  const torus = new THREE.TorusGeometry(0.17, 0.085, 12, 24), dough = K.mat(0xe0a060, 0.8);
  pl.forEach((a, k) => {
    const x = (k - (N - 1) / 2) * SPACE;
    a.obj.position.set(x, LIFT, -0.35);
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 0.05, 28), K.mat(0xffffff, 0.3)); plate.position.set(x + 0.5, 0.93, 0.62); plate.castShadow = true; S.scene.add(plate);
    a.stack = [];
    const ic = ICING[Math.floor(S.rng() * ICING.length)];
    for (let d = 0; d < D; d++) {
      const g = new THREE.Group(), dn = new THREE.Mesh(torus, dough); dn.rotation.x = Math.PI / 2; g.add(dn);
      const top = new THREE.Mesh(torus, K.mat(d % 3 === 2 ? ICING[(d + k) % ICING.length] : ic, 0.4)); top.rotation.x = Math.PI / 2; top.scale.set(0.98, 0.98, 0.6); top.position.y = 0.04; g.add(top);
      g.position.set(x + 0.5, 0.98 + d * 0.105, 0.62); g.scale.setScalar(0.85); g.rotation.y = S.rng() * 6; g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); S.scene.add(g); a.stack.push(g);
    }
    a.eaten = 0; a.bite = 0; a.next = 0.3 + S.rng() * 0.3; a.pause = 0; a.rush = 0; a.base = 0.26 + S.rng() * 0.05; a.done = false;
  });
  // story twists: each fires once at a random time for a random player
  const kinds = ["SUGAR RUSH!", "HICCUPS!", "TUMMY ACHE!", "SUGAR RUSH!", "HICCUPS!"];
  kinds.forEach((kd, j) => twists.push({ t: 5 + j * 3.2 + S.rng() * 2, kd, who: null }));
  S.events.push({ t: 0, s: "start", g: 0 });
}

export function frame(i) {
  S.t = i * K.DT; const t = S.t, dt = K.DT, GO = 2.6, on = t >= GO;
  K.countdownSounds(S, GO);
  if (Math.abs(t - 0.3) < dt / 2) pop.add("12 DONUTS EACH...", "#ffffff", 1.9);
  if (Math.abs(t - GO) < dt / 2) pop.add("EAT!!!", "#7bff8f");
  for (const tw of twists) if (!tw.who && on && t - GO > tw.t && endT === null) {
    const cand = pl.filter((a) => !a.done && a.pause <= 0 && a.rush <= 0); if (!cand.length) continue;
    // hiccups / tummy ache hit the leaders more often, sugar rush helps the ones behind: keeps it close
    cand.sort((m, n) => n.eaten - m.eaten);
    const a = tw.kd === "SUGAR RUSH!" ? cand[Math.min(cand.length - 1, 1 + Math.floor(S.rng() * (cand.length - 1)))] : cand[Math.floor(S.rng() * Math.min(2, cand.length))];
    tw.who = a;
    if (tw.kd === "SUGAR RUSH!") { a.rush = 2.6; S.ev("power", 0.8); } else { a.pause = tw.kd === "HICCUPS!" ? 1.6 : 1.9; S.ev(tw.kd === "HICCUPS!" ? "pep" : "down", 0.8); }
    pop.add(`${a.name.toUpperCase()}: ${tw.kd}`, a.color);
  }
  for (const a of pl) {
    if (on && !a.done) {
      if (a.pause > 0) { a.pause -= dt; a.pose = a.pause > 1.7 ? "dizzy" : "sad";
        if (twists.find((w) => w.who === a && w.kd === "HICCUPS!") && Math.floor(a.pause * 3) !== Math.floor((a.pause + dt) * 3)) { a.land(1.2); S.ev("pep", 0.4); }
        if (a.pause > 0 && twists.find((w) => w.who === a && w.kd === "HICCUPS!")) a.pose = "jump"; }
      else {
        a.pose = "eat"; a.rush = Math.max(0, a.rush - dt); a.next -= dt * (a.rush > 0 ? 2.2 : 1);
        if (a.next <= 0) {
          a.next = a.base + a.eaten * 0.012 + S.rng() * 0.08; a.bite++;
          const top = a.stack[D - 1 - a.eaten]; top.scale.setScalar(0.85 * (1 - a.bite / BITES * 0.75));
          fx.emit(top.position.clone().add(new THREE.Vector3(0, 0.1, 0)), 5, 2, 2, 0.5, 0.2);
          if (a.bite % 2 === 0) S.ev("chip", 0.35);
          if (a.bite >= BITES) {
            top.visible = false; a.bite = 0; a.eaten++; a.fat = 1 + a.eaten * 0.04; a.land(0.6); S.ev("pep", 0.25);
            if (a.eaten === D) { a.done = true; places.push(a); a.pose = "cheer"; S.ev(places.length === 1 ? "win" : "ok", 1);
              conf.emit(a.obj.position.clone().add(new THREE.Vector3(0, 2.5, 0)), 80, 6, 5, 2, 1);
              if (places.length === 1) { winner = a; endT = t; pop.add(`${a.name.toUpperCase()} ATE THEM ALL!`, a.color, 2.2); } }
          }
        }
      }
    } else if (a.done) a.pose = a === winner ? "cheer" : "idle";
    else a.pose = on ? "eat" : "idle";
    a.update(dt);
    // the next donut floats up to the mouth while eating
    const k = D - 1 - a.eaten;
    if (!a.done && k >= 0 && on && a.pause <= 0) { const d = a.stack[k], hx = a.obj.position.x, want = new THREE.Vector3(hx, LIFT + 1.25 * SC, 0.15); d.position.lerp(want, 0.25); }
  }
  if (endT !== null && t - endT > 0.5 && i % 15 === 0) conf.emit(winner.obj.position.clone().add(new THREE.Vector3(0, 3, 0)), 30, 6, 3, 2, 2);
  fx.step(dt, -9); conf.step(dt, -3);
  // camera: wide on the table, slowly closing in; then the winner's huge belly
  let pos, look;
  if (endT !== null && t - endT > 0.6) { const w = winner.obj.position; pos = new THREE.Vector3(w.x * 0.8, 2.9, 4.8); look = new THREE.Vector3(w.x, 1.5, 0); }
  else { const k = Math.min(1, Math.max(0, (t - GO) / 25)), lead = pl.reduce((m, a) => a.eaten > m.eaten ? a : m, pl[0]);
    const fx_ = k > 0.6 ? lead.obj.position.x * 0.5 : 0;
    pos = new THREE.Vector3(fx_ + Math.sin(t * 0.3) * 1.0, 5.2 - k * 1.0, 11 - k * 2.5); look = new THREE.Vector3(fx_ * 0.8, 1.3, 0); }
  K.camera(S, pos, look, 0.05, i === 0);
  const done = endT !== null && t - endT > 5.2;
  if (window.SIM) return { jpg: "", done };
  if (on && endT === null && i % 4 === 0) { const e = pl.map((a) => a.eaten).sort((m, n) => n - m); K.moment(S, e[0] + (e[0] - e[1] <= 1 ? 4 : 0), "SO CLOSE!", pl.find((a) => a.eaten === e[0]).obj.position.clone().add(new THREE.Vector3(0, 1.2, 0))); }
  return { jpg: K.render(S, hud), done };
}

function hud() {
  K.title(S, "DONUT EATING CONTEST");
  panel(S, pl, (a) => `${a.eaten}/${D}`);
  if (endT === null) K.nameTags(S, pl, 2.35 * SC, 34);
  for (const a of pl) if (a.rush > 0) { const p = K.screen(S, a.obj.position.clone().add(new THREE.Vector3(0, 2.9 * SC, 0))); K.txt(S, "RUSH!", p.x, p.y, 34, "#7bff8f"); }
  K.hook(S, "Who eats 12 donuts first?", 2.2);
  K.countdown(S, 2.6);
  pop.draw(K.H * 0.75);
  if (endT !== null && S.t - endT > 0.6) K.winnerCard(S, winner.name, winner.color, endT + 0.6, "Could YOU eat 12? Comment!");
}

export function info() { return K.info(S, { winner: winner ? winner.name : null, game: "Donut Eating Contest" }); }
