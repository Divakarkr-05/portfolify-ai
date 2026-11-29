"""Generate ten structurally different reference pages for evaluation.

Each fixture is a self-contained portfolio page with a distinct design
language: editorial, terminal, gradient, gallery, corporate, asymmetric,
brutalist, pastel, timeline and magazine. Three build their DOM in JavaScript
so the browser renderer is exercised, not just static HTML.
"""
from pathlib import Path

OUT = Path(__file__).parent / "references"
IMG = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='640' height='420'%3E%3Crect width='640' height='420' fill='%23b9a68a'/%3E%3Ccircle cx='320' cy='210' r='120' fill='%235d4b36'/%3E%3C/svg%3E"
IMG2 = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='640' height='420'%3E%3Crect width='640' height='420' fill='%232b3a4a'/%3E%3Crect x='80' y='80' width='480' height='260' fill='%236f8fa8'/%3E%3C/svg%3E"
IMG3 = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='640' height='420'%3E%3Crect width='640' height='420' fill='%23e8c9b8'/%3E%3Cpath d='M0 320 L320 80 L640 320 Z' fill='%23a4512e'/%3E%3C/svg%3E"


def page(title, css, body, script="", body_class=""):
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title><style>{css}</style></head>
<body class="{body_class}">{body}<script>{script}</script></body></html>"""


SECTIONS = {
    "about": "<section id=\"about\"><h2>About</h2><p>I design and build digital products with a focus on clarity, craft and measurable outcomes.</p><p>Eight years across studios and product teams, from first sketch to shipped interface.</p></section>",
    "projects": """<section id="projects"><h2>Selected Work</h2>
      <article class="card"><h3>Atlas Dashboard</h3><p>A fleet analytics interface used by 12,000 operators.</p><span class="tag">Product design</span></article>
      <article class="card"><h3>Field Notes</h3><p>Editorial system for a travel publication.</p><span class="tag">Art direction</span></article>
      <article class="card"><h3>Signal Kit</h3><p>Open-source component library with 40 primitives.</p><span class="tag">Design systems</span></article></section>""",
    "experience": """<section id="experience"><h2>Experience</h2>
      <div class="row"><span>2021 — Present</span><div><h3>Lead Product Designer · Northwind</h3><p>Owned the analytics suite and a team of four designers.</p></div></div>
      <div class="row"><span>2018 — 2021</span><div><h3>Product Designer · Studio Nine</h3><p>Shipped onboarding for three fintech clients.</p></div></div></section>""",
    "skills": """<section id="skills"><h2>Skills</h2><ul class="skills"><li>Product strategy</li><li>Interaction design</li><li>Design systems</li><li>Figma</li><li>User research</li><li>Prototyping</li></ul></section>""",
    "contact": """<section id="contact"><h2>Contact</h2><p>Open to senior product design roles and selected collaborations.</p><p><a href="mailto:alex@example.com">alex@example.com</a></p></section>""",
}


def base_body(hero, order=("about", "projects", "experience", "skills", "contact")):
    return hero + "\n" + "\n".join(SECTIONS[k] for k in order)


NAV = """<header class="nav"><a class="brand" href="#top">Alex Rivera</a><nav><a href="#about">About</a><a href="#projects">Work</a><a href="#experience">Experience</a><a href="#contact">Contact</a></nav></header>"""

FIXTURES = {}

# 1. Editorial light — serif masthead, wide rules, 2-col project grid.
FIXTURES["editorial-light"] = page("Alex Rivera — Editorial", """
:root{--bg:#f7f2e8;--ink:#211d18;--accent:#a4512e;--line:#d8cdbb}
body{margin:0;background:var(--bg);color:var(--ink);font-family:'Newsreader',Georgia,serif;font-size:17px;line-height:1.7}
.nav{display:flex;justify-content:space-between;padding:28px 6vw;border-bottom:1px solid var(--line)}
.nav nav{display:flex;gap:26px}.nav a{color:var(--ink);text-decoration:none;font-size:13px;letter-spacing:.08em;text-transform:uppercase}
.brand{font-weight:600;font-size:20px}
main{max-width:1080px;margin:0 auto;padding:0 6vw}
.hero{padding:110px 0 70px;border-bottom:1px solid var(--line)}
.hero h1{font-size:72px;line-height:1.02;font-weight:500;letter-spacing:-.02em;margin:0 0 22px;max-width:14ch}
.hero p{font-size:20px;color:#5a5146;max-width:52ch}
section{padding:90px 0;border-bottom:1px solid var(--line)}
h2{font-size:13px;text-transform:uppercase;letter-spacing:.18em;color:var(--accent);margin:0 0 34px}
.card{border-top:1px solid var(--line);padding:26px 0;display:grid;grid-template-columns:1fr 1fr;gap:24px}
.card h3{margin:0;font-size:28px;font-weight:500}.card p{margin:0;color:#5a5146}
#projects{display:grid;grid-template-columns:1fr 1fr;gap:0 48px}
#projects h2{grid-column:1/-1}
.tag{font-size:11px;text-transform:uppercase;letter-spacing:.12em;color:var(--accent)}
.row{display:grid;grid-template-columns:160px 1fr;gap:28px;padding:22px 0;border-top:1px solid var(--line)}
.row span{font-size:13px;color:#7a6f60}.row h3{margin:0 0 6px;font-size:21px;font-weight:500}
.skills{list-style:none;padding:0;display:grid;grid-template-columns:repeat(3,1fr);gap:12px;font-size:16px}
@media(max-width:700px){#projects{grid-template-columns:1fr}.hero h1{font-size:44px}}
""", NAV + "<main>" + base_body("<section class=\"hero\" id=\"top\"><h1>Alex Rivera</h1><p>Product designer and occasional writer, building calm interfaces for complex systems.</p></section>") + "</main>")

# 2. Terminal dark — monospace, shell window hero, compact list.
FIXTURES["terminal-dark"] = page("alex@northwind:~$", """
body{margin:0;background:#070b08;color:#d6f5d9;font-family:'JetBrains Mono',monospace;font-size:14px;line-height:1.75}
.nav{display:flex;justify-content:space-between;padding:18px 5vw;border-bottom:1px solid #1d3324}
.nav a{color:#7fae8b;text-decoration:none;font-size:12px;margin-left:20px}.brand{color:#4ade80;font-weight:700}
main{max-width:960px;margin:0 auto;padding:0 5vw}
.hero{margin:48px 0;border:1px solid #23452d;border-radius:8px;overflow:hidden;background:#0b120d}
.bar{display:flex;gap:6px;padding:10px 14px;border-bottom:1px solid #1d3324;background:#0f1a12}
.bar i{width:9px;height:9px;border-radius:50%;background:#2c5c3a}
.hero-body{padding:30px}.hero h1{font-size:52px;margin:6px 0 14px;color:#eafff0;letter-spacing:-.03em}
.prompt{color:#4ade80}.hero p{color:#9fc7aa;max-width:64ch}
section{padding:54px 0;border-top:1px solid #16301f}
h2{font-size:12px;text-transform:uppercase;letter-spacing:.16em;color:#4ade80;margin:0 0 24px}
.card{padding:18px 0;border-bottom:1px solid #16301f}.card h3{margin:0 0 6px;font-size:18px;color:#d6f5d9}
.card p{margin:0;color:#8fb99a}.tag{display:inline-block;margin-top:8px;border:1px solid #2c5c3a;padding:2px 8px;font-size:10px;color:#4ade80}
.row{display:grid;grid-template-columns:180px 1fr;gap:20px;padding:14px 0;border-bottom:1px dashed #1d3324}
.row span{color:#4ade80}.row h3{margin:0 0 4px;font-size:15px}.row p{margin:0;color:#8fb99a}
.skills{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:8px}.skills li{border:1px solid #2c5c3a;padding:5px 10px;font-size:12px}
@media(max-width:700px){.hero h1{font-size:34px}.row{grid-template-columns:1fr}}
""", NAV + "<main>" + base_body("<section class=\"hero\" id=\"top\"><div class=\"bar\"><i></i><i></i><i></i></div><div class=\"hero-body\"><span class=\"prompt\">alex@northwind:~$</span> whoami<h1>Alex Rivera</h1><p>Product designer who ships. I turn messy systems into interfaces people can actually use.</p></div></section>") + "</main>")

# 3. Gradient SaaS — gradient field, centred hero, pill nav, rounded cards with shadow.
FIXTURES["gradient-saas"] = page("Alex Rivera — Product Design", """
body{margin:0;background:linear-gradient(135deg,#2b1055 0%,#4c2a85 45%,#7597de 100%);background-attachment:fixed;color:#f5f3ff;font-family:'Manrope',sans-serif;font-size:16px;line-height:1.65;min-height:100vh}
.nav{position:sticky;top:16px;z-index:5;display:flex;justify-content:space-between;align-items:center;max-width:1040px;margin:16px auto 0;padding:12px 20px;border-radius:999px;background:rgba(20,12,45,.55);backdrop-filter:blur(12px);border:1px solid rgba(255,255,255,.18)}
.nav a{color:#e9e2ff;text-decoration:none;font-size:13px;margin-left:18px}.brand{font-weight:700;margin-left:0!important}
main{max-width:1040px;margin:0 auto;padding:0 6vw}
.hero{text-align:center;padding:120px 0 80px}
.hero h1{font-size:88px;line-height:.98;letter-spacing:-.04em;margin:0 0 20px;background:linear-gradient(90deg,#fff,#c4b5fd);-webkit-background-clip:text;background-clip:text;color:transparent}
.hero p{font-size:19px;color:#d8cff5;max-width:56ch;margin:0 auto 26px}
.btn{display:inline-block;background:#8b5cf6;color:#fff;padding:13px 24px;border-radius:999px;text-decoration:none;font-weight:600;font-size:14px;box-shadow:0 18px 40px -18px #8b5cf6}
section{padding:70px 0;border-top:1px solid rgba(255,255,255,.14)}
h2{font-size:30px;letter-spacing:-.02em;margin:0 0 26px}
#projects{display:grid;grid-template-columns:repeat(3,1fr);gap:18px}
#projects h2{grid-column:1/-1}
.card{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);border-radius:18px;padding:22px;box-shadow:0 24px 60px -30px rgba(0,0,0,.6)}
.card h3{margin:0 0 8px;font-size:18px}.card p{color:#cfc4ee;font-size:13px}
.tag{display:inline-block;margin-top:12px;background:rgba(139,92,246,.25);color:#ddd0ff;border-radius:999px;padding:4px 10px;font-size:11px}
.row{display:grid;grid-template-columns:180px 1fr;gap:20px;padding:18px 0;border-bottom:1px solid rgba(255,255,255,.12)}
.row span{color:#b9a7e8;font-size:13px}.row h3{margin:0 0 4px;font-size:17px}.row p{margin:0;color:#cfc4ee;font-size:14px}
.skills{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:10px}.skills li{background:rgba(255,255,255,.1);border-radius:999px;padding:7px 14px;font-size:13px}
@media(max-width:800px){#projects{grid-template-columns:1fr}.hero h1{font-size:52px}.row{grid-template-columns:1fr}}
""", NAV + "<main>" + base_body("<section class=\"hero\" id=\"top\"><h1>Design that feels effortless.</h1><p>Alex Rivera — product designer for data-heavy products. Currently leading design at Northwind.</p><a class=\"btn\" href=\"#contact\">Start a project</a></section>") + "</main>")

# 4. Gallery image-heavy — full-bleed plates, corner mark, no nav links.
FIXTURES["gallery-image"] = page("Alex Rivera — Selected Work", f"""
body{{margin:0;background:#0a0a0a;color:#f2efe8;font-family:'Space Grotesk',sans-serif;font-size:15px;line-height:1.6}}
.mark{{position:fixed;top:24px;left:24px;z-index:5;font-weight:700;font-size:16px;letter-spacing:.04em}}
.hero{{padding:110px 5vw 30px}}
.hero h1{{font-size:clamp(56px,10vw,132px);line-height:.9;letter-spacing:-.05em;margin:0;text-transform:uppercase}}
.hero p{{color:#a8a49b;max-width:48ch;margin-top:20px}}
main{{padding:0 5vw}}
.gallery{{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:40px 0}}
.gallery img{{width:100%;height:420px;object-fit:cover;display:block;filter:saturate(.85)}}
section{{padding:70px 0;border-top:1px solid #232323}}
h2{{font-size:12px;text-transform:uppercase;letter-spacing:.2em;color:#d9a441;margin:0 0 26px}}
.card{{padding:22px 0;border-bottom:1px solid #232323}}.card h3{{margin:0 0 6px;font-size:24px}}.card p{{margin:0;color:#a8a49b}}
.tag{{font-size:11px;text-transform:uppercase;letter-spacing:.12em;color:#d9a441}}
.row{{display:grid;grid-template-columns:1fr 1fr;gap:18px;padding:18px 0;border-bottom:1px solid #232323}}.row h3{{margin:0 0 4px;font-size:18px}}.row p{{margin:0;color:#a8a49b}}
.skills{{list-style:none;padding:0;display:grid;grid-template-columns:repeat(3,1fr);gap:10px;color:#cfcbc2}}
@media(max-width:800px){{.gallery{{grid-template-columns:1fr}}.gallery img{{height:280px}}}}
""", "<span class=\"mark\">AR</span><main><section class=\"hero\" id=\"top\"><h1>Alex Rivera</h1><p>Image-led product and brand work. Photography, art direction and interface design.</p></section><div class=\"gallery\"><img src=\"" + IMG + "\" alt=\"plate one\"><img src=\"" + IMG2 + "\" alt=\"plate two\"><img src=\"" + IMG3 + "\" alt=\"plate three\"></div>" + base_body("") + "</main>")

# 5. Corporate resume — navy header band, fact cards, strict sections, timeline.
FIXTURES["corporate-resume"] = page("Alex Rivera — Curriculum Vitae", """
body{margin:0;background:#ffffff;color:#1c2a3a;font-family:'DM Sans',sans-serif;font-size:15px;line-height:1.65}
.band{background:#102a43;color:#fff;padding:54px 6vw}
.band-inner{max-width:1060px;margin:0 auto;display:flex;justify-content:space-between;align-items:flex-end;gap:30px}
.band h1{font-size:48px;margin:0 0 6px;letter-spacing:-.02em}.band p{margin:0;color:#b9c9d8}
.contact{text-align:right;font-size:13px;color:#d9e2ec;line-height:1.9}
.facts{max-width:1060px;margin:-28px auto 0;display:grid;grid-template-columns:repeat(4,1fr);gap:12px;padding:0 6vw}
.fact{background:#fff;border:1px solid #d9e2ec;border-radius:4px;padding:16px 18px;box-shadow:0 8px 24px -18px #102a43}
.fact strong{display:block;font-size:24px;color:#b3832f}.fact span{font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:#627d98}
main{max-width:1060px;margin:0 auto;padding:0 6vw}
.hero{padding:48px 0 20px;border-bottom:2px solid #102a43}
.hero h2{font-size:12px;text-transform:uppercase;letter-spacing:.16em;color:#b3832f;margin:0 0 12px}
.hero p{font-size:18px;color:#334e68;max-width:70ch}
section{padding:44px 0;border-bottom:1px solid #e4ebf2}
h2{font-size:12px;text-transform:uppercase;letter-spacing:.16em;color:#b3832f;margin:0 0 22px}
.card{padding:14px 0;border-bottom:1px solid #eef2f6}.card h3{margin:0 0 4px;font-size:17px}.card p{margin:0;color:#486581}
.tag{font-size:11px;color:#b3832f;text-transform:uppercase;letter-spacing:.08em}
.row{display:grid;grid-template-columns:150px 1fr;gap:22px;padding:16px 0;border-left:2px solid #d9e2ec;padding-left:20px;margin-left:4px}
.row span{font-size:12px;color:#829ab1}.row h3{margin:0 0 4px;font-size:16px}.row p{margin:0;color:#486581}
.skills{list-style:none;padding:0;display:grid;grid-template-columns:repeat(3,1fr);gap:8px;font-size:14px}
@media(max-width:760px){.facts{grid-template-columns:repeat(2,1fr)}.band-inner{display:block}.contact{text-align:left;margin-top:16px}.row{grid-template-columns:1fr}}
""", """<div class="band"><div class="band-inner"><div><h1>Alex Rivera</h1><p>Senior Product Designer</p></div><div class="contact">alex@example.com<br>+91 90000 12345<br>Bengaluru, India</div></div></div>
<div class="facts"><div class="fact"><strong>8</strong><span>Years experience</span></div><div class="fact"><strong>24</strong><span>Products shipped</span></div><div class="fact"><strong>4</strong><span>Designers led</span></div><div class="fact"><strong>6</strong><span>Awards</span></div></div>
<main><section class="hero" id="top"><h2>Profile</h2><p>Senior product designer with eight years across analytics, fintech and developer tools.</p></section>""" + base_body("") + "</main>")

# 6. Asymmetric sidebar — fixed rail, split hero, serif display, coral accent.
FIXTURES["asymmetric-sidebar"] = page("Alex Rivera — Studio", """
body{margin:0;background:#fbfaf7;color:#17161a;font-family:'Space Grotesk',sans-serif;font-size:15px;line-height:1.65}
.rail{position:fixed;left:0;top:0;bottom:0;width:240px;border-right:1px solid #e2ded6;padding:34px 26px;display:flex;flex-direction:column;gap:40px;background:#fbfaf7;z-index:5}
.rail .brand{font-weight:700;font-size:17px}.rail nav{display:flex;flex-direction:column;gap:12px}
.rail nav a{color:#5c5850;text-decoration:none;font-size:13px}.rail nav a:hover{color:#e2553c}
.rail .foot{margin-top:auto;font-size:11px;color:#8a857b;line-height:1.9}
main{margin-left:240px;padding:0 5vw}
.hero{display:grid;grid-template-columns:1.1fr .9fr;gap:48px;align-items:center;min-height:78vh;padding:70px 0;border-bottom:1px solid #e2ded6}
.hero h1{font-family:'Fraunces',serif;font-size:76px;line-height:.98;letter-spacing:-.03em;margin:0 0 20px}
.hero p{color:#5c5850;max-width:44ch;font-size:17px}
.portrait{aspect-ratio:4/5;background:#e9e2d6;border-radius:10px;display:grid;place-items:center;font-family:'Fraunces',serif;font-size:64px;color:#e2553c}
section{padding:70px 0;border-bottom:1px solid #e2ded6}
h2{font-family:'Fraunces',serif;font-size:36px;margin:0 0 26px;letter-spacing:-.02em}
#projects{display:grid;grid-template-columns:1fr 1fr;gap:22px}#projects h2{grid-column:1/-1}
.card{background:#fff;border:1px solid #e2ded6;border-radius:10px;padding:22px}.card h3{margin:0 0 6px;font-size:19px}.card p{color:#5c5850;font-size:13px}
.tag{display:inline-block;margin-top:12px;color:#e2553c;font-size:11px;text-transform:uppercase;letter-spacing:.1em}
.row{display:grid;grid-template-columns:140px 1fr;gap:24px;padding:16px 0;border-top:1px solid #e2ded6}.row span{font-size:12px;color:#8a857b}.row h3{margin:0 0 4px;font-size:16px}
.skills{list-style:none;padding:0;display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
@media(max-width:800px){.rail{position:static;width:auto;flex-direction:row;justify-content:space-between;border-right:0;border-bottom:1px solid #e2ded6}.rail nav{flex-direction:row;gap:10px}.rail .foot{display:none}main{margin-left:0}.hero{grid-template-columns:1fr}#projects{grid-template-columns:1fr}.hero h1{font-size:46px}}
""", """<aside class="rail"><div><span class="brand">Alex Rivera</span><nav><a href="#about">About</a><a href="#projects">Work</a><a href="#experience">Experience</a><a href="#contact">Contact</a></nav></div><div class="foot">alex@example.com<br>Bengaluru · IST</div></aside>
<main><section class="hero" id="top"><div><h1>Quiet interfaces for loud problems.</h1><p>Alex Rivera is a product designer working between research, systems and front-end craft.</p></div><div class="portrait">AR</div></section>""" + base_body("") + "</main>")

# 7. Brutalist poster — yellow, black, thick borders, offset shadows, uppercase.
FIXTURES["brutalist-poster"] = page("ALEX RIVERA — DESIGNER", """
body{margin:0;background:#f5e900;color:#0a0a0a;font-family:'Archivo',sans-serif;font-size:16px;line-height:1.5}
.nav{display:flex;justify-content:space-between;padding:16px 4vw;border-bottom:3px solid #0a0a0a;text-transform:uppercase;font-weight:800;font-size:12px;letter-spacing:.08em}
.nav nav a{color:#0a0a0a;text-decoration:none;margin-left:18px}
main{padding:0 4vw}
.hero{padding:60px 0 40px;border-bottom:3px solid #0a0a0a}
.hero h1{font-size:clamp(64px,12vw,168px);line-height:.82;letter-spacing:-.06em;text-transform:uppercase;margin:0;font-weight:900}
.hero p{font-size:20px;max-width:56ch;margin:24px 0 0;font-weight:600}
section{padding:50px 0;border-bottom:3px solid #0a0a0a}
h2{font-size:14px;text-transform:uppercase;letter-spacing:.14em;background:#0a0a0a;color:#f5e900;display:inline-block;padding:4px 10px;margin:0 0 26px}
#projects{display:grid;grid-template-columns:repeat(3,1fr);gap:18px}#projects h2{grid-column:1/-1}
.card{background:#fff;border:3px solid #0a0a0a;box-shadow:8px 8px 0 #0a0a0a;padding:18px}.card h3{margin:0 0 6px;font-size:20px;text-transform:uppercase}.card p{margin:0;font-size:13px}
.tag{display:inline-block;margin-top:10px;border:2px solid #0a0a0a;padding:2px 8px;font-size:10px;text-transform:uppercase}
.row{display:grid;grid-template-columns:180px 1fr;gap:20px;padding:14px 0;border-top:2px solid #0a0a0a}.row span{font-weight:800;font-size:12px;text-transform:uppercase}.row h3{margin:0 0 4px;font-size:17px}
.skills{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:8px}.skills li{border:2px solid #0a0a0a;padding:4px 10px;font-size:12px;font-weight:700;text-transform:uppercase}
@media(max-width:800px){#projects{grid-template-columns:1fr}.row{grid-template-columns:1fr}}
""", NAV + "<main>" + base_body("<section class=\"hero\" id=\"top\"><h1>Alex Rivera</h1><p>Product designer. Loud ideas, clean execution. Available for studio collaborations.</p></section>") + "</main>")

# 8. Pastel cards — soft pink, rounded 24px cards, floating pill nav, shadows.
FIXTURES["pastel-cards"] = page("Alex Rivera — Portfolio", """
body{margin:0;background:#fdf0f5;color:#2a1c26;font-family:'Poppins',sans-serif;font-size:15px;line-height:1.7}
.nav{position:sticky;top:14px;z-index:5;display:flex;justify-content:space-between;align-items:center;max-width:980px;margin:14px auto 0;padding:10px 18px;border-radius:999px;background:#fff;box-shadow:0 12px 30px -18px rgba(120,60,90,.4)}
.nav a{color:#7d5a6b;text-decoration:none;font-size:12px;margin-left:14px}.brand{font-weight:700;color:#2a1c26;margin-left:0!important}
main{max-width:980px;margin:0 auto;padding:0 6vw}
.hero{text-align:center;padding:100px 0 60px}
.hero h1{font-size:72px;line-height:1;letter-spacing:-.03em;margin:0 0 18px;color:#2a1c26}
.hero p{color:#7d5a6b;max-width:54ch;margin:0 auto}
section{padding:60px 0}
h2{font-size:28px;letter-spacing:-.01em;margin:0 0 24px;color:#2a1c26}
#projects{display:grid;grid-template-columns:repeat(2,1fr);gap:20px}#projects h2{grid-column:1/-1}
.card{background:#fff;border-radius:24px;padding:24px;box-shadow:0 20px 50px -30px rgba(120,60,90,.45)}.card h3{margin:0 0 6px;font-size:18px}.card p{color:#7d5a6b;font-size:13px;margin:0}
.tag{display:inline-block;margin-top:12px;background:#fbe1ea;color:#b34f78;border-radius:999px;padding:4px 10px;font-size:11px}
.row{display:grid;grid-template-columns:160px 1fr;gap:18px;padding:16px 0;border-bottom:1px solid #f3d9e3}.row span{color:#b34f78;font-size:12px}.row h3{margin:0 0 4px;font-size:16px}.row p{margin:0;color:#7d5a6b;font-size:13px}
.skills{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:8px}.skills li{background:#fff;border-radius:999px;padding:7px 14px;font-size:12px;box-shadow:0 8px 20px -14px rgba(120,60,90,.4)}
@media(max-width:700px){#projects{grid-template-columns:1fr}.hero h1{font-size:46px}.row{grid-template-columns:1fr}}
""", NAV + "<main>" + base_body("<section class=\"hero\" id=\"top\"><h1>Alex Rivera</h1><p>Product designer making soft, useful things for hard problems.</p></section>") + "</main>")

# 9. Timeline dark — rose, display serif, sticky identity, vertical track.
FIXTURES["timeline-dark"] = page("Alex Rivera — Timeline", """
body{margin:0;background:#140a10;color:#fbe8f0;font-family:'Poppins',sans-serif;font-size:15px;line-height:1.7}
.nav{display:flex;justify-content:space-between;padding:22px 5vw;border-bottom:1px solid #3a1f2c}
.nav a{color:#d9a9bd;text-decoration:none;font-size:12px;margin-left:18px}.brand{font-family:'Playfair Display',serif;font-size:19px;color:#fbe8f0;margin-left:0!important}
main{max-width:1060px;margin:0 auto;padding:0 5vw}
.hero{display:grid;grid-template-columns:.9fr 1.1fr;gap:48px;padding:80px 0;border-bottom:1px solid #3a1f2c}
.hero h1{font-family:'Playfair Display',serif;font-size:72px;line-height:1;margin:0 0 16px}
.hero p{color:#d9a9bd;max-width:40ch}
.track{display:flex;flex-direction:column;gap:22px;border-left:1px solid #5a3244;padding-left:24px}
.track div{position:relative}.track div::before{content:"";position:absolute;left:-29px;top:8px;width:9px;height:9px;border-radius:50%;background:#ff7aa8}
.track span{font-size:11px;color:#ff7aa8;letter-spacing:.08em}.track strong{display:block;font-family:'Playfair Display',serif;font-size:19px}.track p{margin:4px 0 0;color:#d9a9bd;font-size:13px}
section{padding:64px 0;border-bottom:1px solid #3a1f2c}
h2{font-family:'Playfair Display',serif;font-size:34px;margin:0 0 24px}
#projects{display:grid;grid-template-columns:1fr 1fr;gap:18px}#projects h2{grid-column:1/-1}
.card{border:1px solid #3a1f2c;border-radius:20px;padding:22px;background:#1d0f17}.card h3{margin:0 0 6px;font-size:18px}.card p{color:#d9a9bd;font-size:13px;margin:0}
.tag{display:inline-block;margin-top:10px;background:#3a1f2c;color:#ff7aa8;border-radius:999px;padding:3px 10px;font-size:10px;text-transform:uppercase}
.row{display:grid;grid-template-columns:140px 1fr;gap:22px;padding:16px 0;border-top:1px solid #3a1f2c}.row span{color:#ff7aa8;font-size:12px}.row h3{margin:0 0 4px;font-size:16px}
.skills{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:8px}.skills li{border:1px solid #5a3244;border-radius:999px;padding:5px 12px;font-size:12px}
@media(max-width:800px){.hero{grid-template-columns:1fr}#projects{grid-template-columns:1fr}.hero h1{font-size:44px}.row{grid-template-columns:1fr}}
""", NAV + "<main>" + base_body("<section class=\"hero\" id=\"top\"><div><h1>Alex Rivera</h1><p>Eight years of product design, told as a timeline of teams, launches and lessons.</p></div><div class=\"track\"><div><span>2021 — NOW</span><strong>Lead Product Designer</strong><p>Northwind · analytics suite</p></div><div><span>2018 — 2021</span><strong>Product Designer</strong><p>Studio Nine · fintech onboarding</p></div><div><span>2016 — 2018</span><strong>UI Designer</strong><p>Fieldwork · editorial platforms</p></div></div></section>") + "</main>")

# 10. Magazine grid — JS-rendered DOM, three columns, small caps, sticky top bar.
FIXTURES["magazine-grid"] = page("Alex Rivera — Journal", """
body{margin:0;background:#f4f4f1;color:#141414;font-family:'Libre Baskerville',serif;font-size:15px;line-height:1.75}
.nav{position:sticky;top:0;z-index:5;display:flex;justify-content:space-between;padding:14px 4vw;background:#f4f4f1;border-bottom:1px solid #cfcfc8}
.nav a{color:#141414;text-decoration:none;font-size:11px;letter-spacing:.12em;text-transform:uppercase;margin-left:16px}.brand{font-family:'Archivo',sans-serif;font-weight:800;margin-left:0!important}
main{max-width:1180px;margin:0 auto;padding:0 4vw}
.hero{padding:80px 0 50px;border-bottom:1px solid #cfcfc8}
.hero h1{font-family:'Archivo',sans-serif;font-size:96px;line-height:.92;letter-spacing:-.05em;margin:0 0 18px;text-transform:uppercase}
.hero p{font-size:18px;max-width:60ch;color:#3a3a36}
section{padding:54px 0;border-bottom:1px solid #cfcfc8}
h2{font-family:'Archivo',sans-serif;font-size:12px;text-transform:uppercase;letter-spacing:.18em;color:#1f5e4a;margin:0 0 24px}
#projects{display:grid;grid-template-columns:repeat(3,1fr);gap:26px}#projects h2{grid-column:1/-1}
.card{border-top:2px solid #141414;padding-top:12px}.card h3{font-family:'Archivo',sans-serif;margin:0 0 6px;font-size:18px}.card p{margin:0;font-size:13px;color:#3a3a36}
.tag{display:inline-block;margin-top:10px;font-family:'Archivo',sans-serif;font-size:10px;text-transform:uppercase;letter-spacing:.1em;color:#1f5e4a}
.row{display:grid;grid-template-columns:160px 1fr;gap:22px;padding:14px 0;border-top:1px solid #cfcfc8}.row span{font-family:'Archivo',sans-serif;font-size:11px;text-transform:uppercase;color:#1f5e4a}.row h3{margin:0 0 4px;font-size:16px;font-family:'Archivo',sans-serif}
.skills{list-style:none;padding:0;display:grid;grid-template-columns:repeat(3,1fr);gap:8px;font-size:13px}
@media(max-width:800px){#projects{grid-template-columns:1fr}.hero h1{font-size:52px}.row{grid-template-columns:1fr}}
""", """<header class="nav"><a class="brand" href="#top">ALEX RIVERA</a><nav><a href="#about">About</a><a href="#projects">Work</a><a href="#experience">Experience</a><a href="#contact">Contact</a></nav></header>
<main><section class="hero" id="top"><h1>Alex Rivera</h1><p>Product designer and systems thinker. This page is a journal of work, process and the occasional strong opinion.</p></section><div id="root"></div></main>
<script>
const SECTIONS = """ + repr(SECTIONS) + """;
const root = document.getElementById('root');
for (const key of ['about','projects','experience','skills','contact']) root.insertAdjacentHTML('beforeend', SECTIONS[key]);
</script>""")

OUT.mkdir(parents=True, exist_ok=True)
for name, html in FIXTURES.items():
    (OUT / f"{name}.html").write_text(html)
print("wrote", len(FIXTURES), "fixtures to", OUT)
