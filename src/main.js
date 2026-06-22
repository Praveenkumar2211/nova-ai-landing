import "./styles.css";
import Lenis from "lenis";
import { gsap } from "gsap";
import Experience from "./three/Experience.js";

/* ============================================================
   Boot
   ============================================================ */
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// inject film-grain overlay
const grain = document.createElement("div");
grain.className = "grain";
document.body.appendChild(grain);

const canvas = document.getElementById("webgl");

let booted = false;
function bootOut() {
  if (booted) return;
  booted = true;
  hideLoader();
}

const experience = new Experience(canvas, { onReady: bootOut });
experience.start();
// hard fallback in case the first frame never reports ready
setTimeout(bootOut, 2500);

/* ============================================================
   Smooth scroll (Lenis) — drives the 3D scroll progress
   ============================================================ */
const lenis = new Lenis({
  duration: reduceMotion ? 0 : 1.15,
  easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
  smoothWheel: !reduceMotion,
  wheelMultiplier: 1,
  touchMultiplier: 1.4,
});

const railFill = document.querySelector(".scroll-rail__fill");
const nav = document.getElementById("nav");

lenis.on("scroll", ({ scroll, limit }) => {
  const p = limit > 0 ? scroll / limit : 0;
  experience.setScrollProgress(p);
  if (railFill) railFill.style.width = (p * 100).toFixed(2) + "%";
  if (nav) nav.classList.toggle("is-scrolled", scroll > 30);
});

// drive Lenis via gsap ticker for a single, stable RAF source
gsap.ticker.add((time) => lenis.raf(time * 1000));
gsap.ticker.lagSmoothing(0);

// exposed for scripted control / debugging
window.lenis = lenis;

/* ============================================================
   Anchor links → smooth Lenis scroll
   ============================================================ */
document.querySelectorAll("[data-scroll]").forEach((link) => {
  link.addEventListener("click", (e) => {
    const id = link.getAttribute("href");
    if (!id || !id.startsWith("#")) return;
    const target = id === "#" ? document.body : document.querySelector(id);
    if (!target) return;
    e.preventDefault();
    lenis.scrollTo(target, { offset: 0, duration: 1.3 });
  });
});

/* ============================================================
   Reveal-on-scroll (IntersectionObserver) with staggered delay
   ============================================================ */
const REVEAL = [
  ".section__head",
  ".lede",
  ".card",
  ".step",
  ".stat",
  ".quote",
  ".logos",
  ".cta__form",
  ".cta__note",
];

const revealEls = [];
document.querySelectorAll(REVEAL.join(",")).forEach((el) => {
  if (el.closest(".section--hero")) return; // hero gets its own intro
  el.setAttribute("data-reveal", "");
  revealEls.push(el);
});

// stagger cards / steps / stats inside the same group
["card", "step", "stat"].forEach((cls) => {
  document.querySelectorAll("." + cls).forEach((el, i) => {
    if (i < 4) el.setAttribute("data-delay", String(i + 1));
  });
});

const io = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-in");
        io.unobserve(entry.target);
      }
    });
  },
  { threshold: 0.15, rootMargin: "0px 0px -8% 0px" }
);
revealEls.forEach((el) => io.observe(el));

/* ============================================================
   Stat counters
   ============================================================ */
function animateCount(el) {
  const target = parseFloat(el.dataset.count || "0");
  const dec = parseInt(el.dataset.decimals || "0", 10);
  const dur = 1700;
  const start = performance.now();
  function frame(now) {
    const t = Math.min(1, (now - start) / dur);
    const eased = 1 - Math.pow(1 - t, 3);
    const val = target * eased;
    el.textContent = dec ? val.toFixed(dec) : Math.round(val).toLocaleString();
    if (t < 1) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

const statsIO = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.querySelectorAll(".stat__num").forEach(animateCount);
        statsIO.unobserve(entry.target);
      }
    });
  },
  { threshold: 0.4 }
);
const statsBlock = document.querySelector(".stats");
if (statsBlock) statsIO.observe(statsBlock);

/* ============================================================
   Hero intro + loader exit
   ============================================================ */
function heroIntro() {
  const tl = gsap.timeline({ defaults: { ease: "power3.out" } });
  tl.from(".pill", { y: 20, opacity: 0, duration: 0.7 })
    .from(".hero__title .grad", { filter: "blur(14px)", opacity: 0, duration: 1 }, "-=0.3")
    .from(".hero__title", { y: 40, opacity: 0, duration: 1 }, "-=0.9")
    .from(".hero__title ~ .lede", { y: 24, opacity: 0, duration: 0.8 }, "-=0.6")
    .from(".hero__actions", { y: 24, opacity: 0, duration: 0.8 }, "-=0.5")
    .from(".hero__scroll", { opacity: 0, duration: 0.8 }, "-=0.4");
}

function hideLoader() {
  const loader = document.getElementById("loader");
  if (!loader) return;
  loader.classList.add("is-done");
  setTimeout(() => loader.remove(), 900);
  heroIntro();
}

/* ============================================================
   Start
   ============================================================ */
// Reveal-on-scroll for the hero happens once the scene is ready.
window.addEventListener("load", bootOut);

// keep ScrollTrigger-style layouts in sync on resize
window.addEventListener("resize", () => lenis.resize());
