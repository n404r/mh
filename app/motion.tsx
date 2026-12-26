"use client";
import { useEffect, useState, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Pause, Play } from "lucide-react";
gsap.registerPlugin(ScrollTrigger);
export function Motion() {
  useEffect(() => {
    function pending(event: SubmitEvent) {
      const button = event.submitter;
      if (!button || event.defaultPrevented) return;
      if (button.hasAttribute("aria-busy")) {
        event.preventDefault();
        return;
      }
      button.setAttribute("aria-busy", "true");
    }
    function reset() {
      document
        .querySelectorAll("button[aria-busy]")
        .forEach((el) => el.removeAttribute("aria-busy"));
    }
    document.addEventListener("submit", pending);
    window.addEventListener("pageshow", reset);
    return () => {
      document.removeEventListener("submit", pending);
      window.removeEventListener("pageshow", reset);
    };
  }, []);
  useEffect(() => {
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      const enter = gsap.timeline({ defaults: { ease: "power3.out" } });
      const words = document.querySelectorAll(".word i");
      if (words.length)
        enter.from(words, {
          yPercent: 110,
          rotation: 9,
          stagger: 0.035,
          duration: 0.68,
        });
      else enter.from("main h1", { x: -18, opacity: 0.3, duration: 0.34 });
      const animate = (selector: string, vars: gsap.TweenVars) => {
        const nodes = gsap.utils.toArray<Element>(selector);
        if (nodes.length) enter.from(nodes, vars, 0);
      };
      animate(".layer", {
        y: -95,
        opacity: 0,
        stagger: 0.14,
        duration: 0.84,
        ease: "back.out(1.35)",
      });
      animate(".planet", {
        scale: 0.24,
        transformOrigin: "50% 50%",
        rotation: -55,
        opacity: 0,
        delay: 0.22,
        duration: 1.05,
      });
      animate(
        ".console main>section,.console main>.table,.public main:not(.plans)>section,.console main>form",
        {
          y: 16,
          opacity: 0.45,
          duration: 0.38,
          stagger: { amount: 0.14 },
          clearProps: "transform,opacity",
        },
      );
      for (const el of document.querySelectorAll(
        ".pricing,.steps li,.faq details,.specs li",
      )) {
        gsap.from(el, {
          scrollTrigger: { trigger: el, start: "top 97%", once: true },
          y: 30,
          opacity: 0.65,
          duration: 0.6,
          ease: "power3.out",
          clearProps: "transform,opacity",
        });
      }
      if (words.length) {
        gsap.to(".artwork", {
          scrollTrigger: {
            trigger: ".hero",
            start: "top top",
            end: "bottom top",
            scrub: 0.6,
          },
          yPercent: 15,
          rotation: 8,
        });
        gsap.to(".steps .orbit", {
          rotation: 180,
          scrollTrigger: { trigger: ".steps", scrub: true },
        });
      }
    });
    return () => media.revert();
  }, []);
  return null;
}
export function Machine() {
  const el = useRef<HTMLElement>(null);
  const [paused, pause] = useState(false);
  useEffect(() => {
    const node = el.current!;
    const media = gsap.matchMedia();
    media.add(
      "(prefers-reduced-motion: no-preference)",
      () => {
        if (paused) return;
        const loop = gsap.timeline({ repeat: -1 });
        loop
          .to(
            ".hovering",
            { y: -14, ease: "sine.inOut", duration: 3, repeat: 3, yoyo: true },
            0,
          )
          .to(
            ".meridian",
            {
              attr: {
                rx: (_: number, target: SVGElement) =>
                  Number(target.dataset.end),
              },
              ease: "none",
              duration: 2,
              repeat: 5,
            },
            0,
          )
          .to(
            ".signal",
            { strokeDashoffset: -540, duration: 6, repeat: 1, ease: "none" },
            0,
          )
          .to(
            ".glint",
            {
              scale: 0.3,
              rotation: 90,
              transformOrigin: "50% 50%",
              duration: 1,
              repeat: 9,
              stagger: 0.28,
              yoyo: true,
            },
            0,
          )
          .to(
            ".led",
            {
              opacity: 0.18,
              duration: 0.25,
              repeat: 39,
              stagger: 0.13,
              yoyo: true,
            },
            0,
          );
        const watch = new IntersectionObserver(([e]) =>
          loop.paused(!e.isIntersecting),
        );
        watch.observe(node);
        const x = gsap.quickTo(".steer", "x", { duration: 0.8 }),
          y = gsap.quickTo(".steer", "y", { duration: 0.8 });
        function steer(e: PointerEvent) {
          if (e.pointerType !== "mouse") return;
          const b = node.getBoundingClientRect();
          x(32 * ((e.clientX - b.left) / b.width - 0.5));
          y(24 * ((e.clientY - b.top) / b.height - 0.5));
        }
        function reset() {
          x(0);
          y(0);
        }
        node.addEventListener("pointermove", steer);
        node.addEventListener("pointerleave", reset);
        return () => {
          watch.disconnect();
          node.removeEventListener("pointermove", steer);
          node.removeEventListener("pointerleave", reset);
        };
      },
      node,
    );
    return () => media.revert();
  }, [paused]);
  return (
    <figure ref={el} className="machine">
      <svg viewBox="0 0 620 590" className="artwork" aria-hidden="true">
        <defs>
          <linearGradient id="steel">
            <stop stopColor="#414443" />
            <stop offset=".02" stopColor="#969895" />
            <stop offset=".07" stopColor="#383937" />
            <stop offset=".45" stopColor="#191a18" />
            <stop offset=".5" stopColor="#595a56" />
            <stop offset=".52" stopColor="#181916" />
            <stop offset=".96" stopColor="#30312e" />
            <stop offset="1" stopColor="#858781" />
          </linearGradient>
          <linearGradient id="lid" x2=".8" y2=".8">
            <stop stopColor="#141613" />
            <stop offset=".5" stopColor="#757872" />
            <stop offset="1" stopColor="#252621" />
          </linearGradient>
          <radialGradient id="sphere" cx=".34" cy=".26" r=".76">
            <stop stopColor="#e5ff92" />
            <stop offset=".5" stopColor="#baff39" />
            <stop offset=".82" stopColor="#88ce1d" />
            <stop offset="1" stopColor="#354e11" />
          </radialGradient>
          <radialGradient id="aura">
            <stop stopColor="#baff39" stopOpacity=".32" />
            <stop offset="1" stopColor="#baff39" stopOpacity="0" />
          </radialGradient>
          <pattern id="dots" width="4" height="4" patternUnits="userSpaceOnUse">
            <circle r=".8" fill="#141610" opacity=".28" />
          </pattern>
        </defs>
        <circle cx="310" cy="255" r="250" fill="url(#aura)" />
        {[222, 270].map((r) => (
          <circle
            key={r}
            cx="310"
            cy="278"
            r={r}
            stroke="#878c7c"
            strokeOpacity=".45"
            strokeDasharray="2 7"
            fill="none"
          />
        ))}
        {[0, 1, 2].map((i) => (
          <g key={i} transform={`translate(0 ${456 - i * 58})`}>
            <g className="layer">
              <path
                d="M110 0H510V33Q510 42 498 47L326 116Q310 122 294 116L122 47Q110 42 110 33Z"
                fill="url(#steel)"
                stroke="#92958b"
              />
              <path
                d="M122 -9L295 -76Q310 -82 325 -76L498 -9Q521 0 498 10L325 79Q310 85 295 79L122 10Q99 0 122 -9Z"
                fill="url(#lid)"
                stroke="#bcc0b4"
                strokeWidth="1.6"
              />
              <path
                d="M134 0L310 -68L486 0L310 71Z"
                fill="#181a17"
                stroke="#080906"
              />
              <path
                d="M134 0L310 -68L486 0L310 71Z"
                fill={i === 2 ? "url(#aura)" : "#baff39"}
              />
              <g transform="matrix(1 .4 0 1 131 20)">
                <rect
                  width="145"
                  height="21"
                  rx="5"
                  fill="#0e100d"
                  stroke="#636662"
                />
                {[0, 1, 2].map((j) => (
                  <circle
                    key={j}
                    className="led"
                    cx={12 + j * 10}
                    cy="10"
                    r="2.8"
                    fill="#c3ff49"
                  />
                ))}
                {Array.from({ length: 19 }, (_, j) => (
                  <path
                    key={j}
                    d={`M${47 + 5 * j} 5v11`}
                    stroke="#50534b"
                    strokeWidth="2"
                  />
                ))}
              </g>
              <g transform="matrix(1 -.4 0 1 337 78)">
                {Array.from({ length: 31 }, (_, j) => (
                  <path
                    key={j}
                    d={`M${j * 5} 0v19`}
                    stroke="#070805"
                    strokeWidth="3"
                  />
                ))}
              </g>
            </g>
          </g>
        ))}
        <g className="steer">
          <g className="hovering">
            <g className="planet">
              <g transform="translate(310 194) rotate(-21)">
                <ellipse rx="252" ry="58" stroke="#faf9ea" fill="none" />
                <circle
                  r="142"
                  fill="url(#sphere)"
                  stroke="#dcff87"
                  strokeWidth="2"
                />
                <circle r="142" fill="url(#dots)" />
                <g stroke="#17220a" strokeWidth="1.55" fill="none">
                  {Array.from({ length: 9 }, (_, i) => (
                    <ellipse
                      key={i}
                      className="meridian"
                      rx={142 * Math.sin((i * Math.PI) / 18)}
                      data-end={142 * Math.sin(((i + 1) * Math.PI) / 18)}
                      ry="142"
                    />
                  ))}
                  {Array.from({ length: 13 }, (_, i) => {
                    const a = ((i - 6) * Math.PI) / 14;
                    return (
                      <ellipse
                        key={i}
                        cy={140 * Math.sin(a)}
                        rx={142 * Math.cos(a)}
                        ry={21 * Math.cos(a)}
                      />
                    );
                  })}
                </g>
                <path
                  d="M-252 0a252 58 0 0 0 504 0"
                  fill="none"
                  stroke="#fffdef"
                  strokeWidth="2"
                />
                <ellipse
                  className="signal"
                  rx="252"
                  ry="58"
                  stroke="ivory"
                  strokeWidth="11"
                  strokeLinecap="round"
                  strokeDasharray="1 539"
                  pathLength="1080"
                  fill="none"
                />
              </g>
            </g>
          </g>
        </g>
        {[
          [119, 99, 1],
          [495, 228, 0.82],
          [558, 330, 0.38],
          [216, 31, 0.42],
          [69, 387, 0.62],
          [504, 64, 0.4],
        ].map(([x, y, s]) => (
          <g key={x} transform={`translate(${x} ${y}) scale(${s})`}>
            <path
              className="glint"
              d="M0 -28Q2 -2 24 0Q2 2 0 28Q-2 2 -24 0Q-2 -2 0 -28"
              fill="#fffcec"
            />
          </g>
        ))}
      </svg>
      <button
        type="button"
        aria-label={paused ? "Play animation" : "Pause animation"}
        onClick={() => pause(!paused)}
      >
        {paused ? <Play /> : <Pause />}
      </button>
    </figure>
  );
}
