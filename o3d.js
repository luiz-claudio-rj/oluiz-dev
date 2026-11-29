/* O "o" de oluiz.dev em 3D, desenhado fora da página.
   Este worker recebe um OffscreenCanvas do tamanho da tela e desenha o "o" só dentro do retângulo
   que a página manda (o topo, a coluna dos projetos ou o meio do caminho entre os dois).
   A página nunca roda three.js: só avisa o que mudou (rolagem, mouse, dedo, projeto em foco). */
import * as THREE from './vendor/three-0.170.0.module.min.js';
import { RoomEnvironment } from './vendor/RoomEnvironment-0.170.0.js';

const RAIO = 2.85;                         // maior distância das bolinhas ao centro, com folga
let render, cena, cam, grupo, o, geoInteira, matBola, orbitas = [];
let alto = 0, quieto = false, ativo = true, ultimo = 0, t = 0, comeco = 0, limpo = false;
const est = { a: null, b: null, k: 0, rolagem: 0, foco: -1 };
const mira = { x: 0, y: 0 }, atual = { x: 0, y: 0 };
let giro = 0, velGiro = 0, arrastando = false, quique = null;

// curvas iguais às do GSAP usadas na página
const curva = {
  inOut2: x => x < .5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2,
  out3: x => 1 - (1 - x) ** 3,
  out1: x => 1 - (1 - x) ** 2,
  elastico: x => x === 0 ? 0 : x === 1 ? 1 : 2 ** (-10 * x) * Math.sin((x * 10 - .75) * (2 * Math.PI / 3)) + 1,
};
const faixa = (agora, ini, dur) => Math.min(Math.max((agora - ini) / dur, 0), 1);

function montar({ canvas, dpr, largura, altura, cor }) {
  try { render = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' }); }
  catch { postMessage({ t: 'falhou' }); return false; }
  render.setPixelRatio(dpr);
  render.setSize(largura, altura, false);
  render.toneMapping = THREE.NeutralToneMapping;        // mantém o amarelo saturado
  alto = altura;

  cena = new THREE.Scene();
  cena.environment = new THREE.PMREMGenerator(render).fromScene(new RoomEnvironment(), .04).texture;
  cena.environmentIntensity = .9;
  cam = new THREE.PerspectiveCamera(32, 1, .1, 60);

  grupo = new THREE.Group();
  grupo.rotation.set(.35, -.5, 0);
  cena.add(grupo);
  geoInteira = new THREE.TorusGeometry(1.3, .5, 72, 220);
  o = new THREE.Mesh(geoInteira,
    new THREE.MeshPhysicalMaterial({ color: '#FFD23F', roughness: .2, metalness: 0, clearcoat: 1, clearcoatRoughness: .12 }));
  grupo.add(o);

  matBola = new THREE.MeshPhysicalMaterial({ color: cor, roughness: .3, clearcoat: .6 });
  orbitas = [0, 1, 2, 3].map(i => {
    const pivo = new THREE.Group();
    pivo.rotation.set(1.1 + i * .55, i * 1.2, i * .8);
    const bola = new THREE.Mesh(new THREE.SphereGeometry(.16, 40, 20), matBola);
    const raio = [1.95, 2.15, 2.35, 2.05][i];          // cabe no RAIO mesmo com a bolinha em destaque
    bola.position.x = raio;
    pivo.add(bola);
    grupo.add(pivo);
    return { pivo, bola, raio, vel: .32 + i * .11, escala: 1, alvo: 1, turbo: 0 };
  });
  return true;
}

// a entrada: o "o" se desenha como um traço de caneta e as bolinhas saem de dentro dele
function entrada(s) {
  if (quieto) return;
  const arco = faixa(s, .2, 1.2);
  if (arco < 1) {
    if (o.geometry !== geoInteira) o.geometry.dispose();
    o.geometry = new THREE.TorusGeometry(1.3, .5, 48, 120, Math.max(curva.inOut2(arco), .001) * Math.PI * 2);
  } else if (o.geometry !== geoInteira) { o.geometry.dispose(); o.geometry = geoInteira; }
  orbitas.forEach((orb, i) => {
    const ini = 1.05 + i * .08;
    orb.abre = curva.out3(faixa(s, ini, .9));
    orb.nasce = curva.out1(faixa(s, ini, .3));
  });
}

function desenhar(r) {
  if (!r || !r.width || !r.height || r.top > alto || r.top + r.height < 0) {
    if (!limpo) { render.clear(); limpo = true; }
    return;
  }
  limpo = false;
  render.setViewport(r.left, alto - r.top - r.height, r.width, r.height);
  cam.aspect = r.width / r.height;
  cam.position.set(0, 0, RAIO / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) / Math.min(1, cam.aspect));
  cam.updateProjectionMatrix();
  render.render(cena, cam);
}

const misturar = (a, b, k) => ({ left: a.left + (b.left - a.left) * k, top: a.top + (b.top - a.top) * k,
  width: a.width + (b.width - a.width) * k, height: a.height + (b.height - a.height) * k });

const proximo = f => (self.requestAnimationFrame ? self.requestAnimationFrame(f) : setTimeout(() => f(performance.now()), 16));
let rodando = false;
function retomar() { if (rodando || !ativo) return; rodando = true; ultimo = performance.now(); proximo(quadro); }

function quadro(agora) {
  if (!ativo) { rodando = false; render.clear(); limpo = true; return; }
  const dt = Math.min((agora - ultimo) / 1000, .05) * (quieto ? .2 : 1); ultimo = agora; t += dt;
  entrada((agora - comeco) / 1000);
  atual.x += (mira.x - atual.x) * .05;
  atual.y += (mira.y - atual.y) * .05;
  if (!arrastando) { giro += velGiro; velGiro *= .94; }  // solto, o giro continua e vai parando
  const k = est.k;
  o.rotation.x = t * .25 + atual.y;
  o.rotation.y = t * .35 + atual.x + est.rolagem * .0025 + giro + k * Math.PI * 2;
  grupo.rotation.z = Math.sin(k * Math.PI) * .45;     // inclina no meio do caminho, como uma curva
  if (quique) {
    const p = faixa(agora, quique, 1100);
    o.scale.setScalar(.72 + .28 * curva.elastico(p));
    if (p >= 1) quique = null;
  }
  orbitas.forEach((orb, i) => {
    orb.pivo.rotation.z += orb.vel * (1 + orb.turbo) * dt;
    orb.turbo *= .96;
    const alvo = k > .5 && est.foco === i ? 2.1 : orb.alvo;
    orb.escala += (alvo - orb.escala) * .12;
    orb.bola.scale.setScalar(orb.escala * Math.max(orb.nasce ?? 1, .001));
    orb.bola.position.x = orb.raio * (orb.abre ?? 1);
  });
  desenhar(k > 0 && est.b ? misturar(est.a, est.b, k) : est.a);
  proximo(quadro);
}

onmessage = ({ data: m }) => {
  switch (m.t) {
    case 'inicio':
      quieto = m.quieto;
      if (!montar(m)) return;
      Object.assign(est, m.estado);
      comeco = performance.now();
      postMessage({ t: 'pronto' });
      retomar();
      break;
    case 'tamanho': alto = m.altura; render.setSize(m.largura, m.altura, false); break;
    case 'estado': Object.assign(est, m.estado); break;
    case 'ativo': ativo = m.ativo; retomar(); break;
    case 'mira': mira.x = m.x; mira.y = m.y; break;
    case 'segura': arrastando = true; velGiro = 0; break;
    case 'arrasta': giro += m.dx * .02; velGiro = m.dx * .02; break;
    case 'solta': arrastando = false; if (quieto) velGiro = 0; break;
    case 'toque': if (!quieto) { quique = performance.now(); orbitas.forEach(orb => (orb.turbo = 7)); } break;
    case 'alvo': if (orbitas[m.i]) orbitas[m.i].alvo = m.v; break;
    case 'cor': matBola.color.set(m.cor); break;
  }
};
