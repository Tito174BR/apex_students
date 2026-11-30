"""Gera as ilustrações das disciplinas (frontend/src/assets/subjects/*.svg).

Uso (na raiz): python3 frontend/scripts/gen-subject-art.py frontend/src/assets/subjects

Mesmo esqueleto para todas: fundo em degradê da disciplina, dois círculos
suaves e uma grade de pontos, e um pictograma central em traço branco com
um detalhe na cor de destaque.
"""
import math
import pathlib
import sys

OUT = pathlib.Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)

def st(w=8):
    return f'stroke="#fff" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"'


S = st()
SOFT = 'fill="#fff" fill-opacity=".16"'


def frame(c1, c2, body):
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{c1}"/><stop offset="1" stop-color="{c2}"/></linearGradient>
<pattern id="dots" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.6" fill="#fff" fill-opacity=".22"/></pattern>
</defs>
<rect width="320" height="320" fill="url(#bg)"/>
<circle cx="268" cy="52" r="120" fill="#fff" fill-opacity=".07"/>
<circle cx="30" cy="300" r="96" fill="#000" fill-opacity=".08"/>
<rect x="0" y="200" width="120" height="120" fill="url(#dots)"/>
{body}
</svg>
'''


def matematica(a, c2):
    tiles = ''.join(
        f'<rect x="{x}" y="{y}" width="68" height="68" rx="16" {SOFT} stroke="#fff" stroke-opacity=".5" stroke-width="3"/>'
        for x, y in [(84, 84), (168, 84), (84, 168), (168, 168)]
    )
    return tiles + f'''<path d="M102 118h32M118 102v32M186 118h32M107 186l22 22M129 186l-22 22M186 202h32" {S} fill="none"/>
<circle cx="202" cy="187" r="6" fill="{a}"/><circle cx="202" cy="217" r="6" fill="{a}"/>'''


def geometria(a, c2):
    return f'''<path d="M84 228 150 96l66 132Z" {S} {SOFT}/>
<circle cx="206" cy="146" r="46" fill="{a}" fill-opacity=".9" stroke="#fff" stroke-width="6"/>
<path d="M150 96v132" stroke="#fff" stroke-width="4" stroke-dasharray="6 10" stroke-linecap="round"/>'''


def calculo(a, c2):
    return f'''<path d="M76 244h176M80 248V76" stroke="#fff" stroke-opacity=".6" stroke-width="6" stroke-linecap="round" fill="none"/>
<path d="M90 220c50 0 60-110 150-120" {S} fill="none"/>
<path d="M112 218 188 109" stroke="{a}" stroke-width="6" stroke-linecap="round"/>
<circle cx="150" cy="164" r="10" fill="{a}" stroke="#fff" stroke-width="4"/>'''


def algebra(a, c2):
    cells = []
    for i, y in enumerate([112, 152, 192]):
        for j, x in enumerate([124, 164, 204]):
            fill = a if i == j else '#fff'
            op = '1' if i == j else '.75'
            cells.append(f'<rect x="{x - 12}" y="{y - 12}" width="24" height="24" rx="7" fill="{fill}" fill-opacity="{op}"/>')
    return f'''<path d="M108 84H90v152h18M220 84h18v152h-18" {S} fill="none"/>''' + ''.join(cells)


def estatistica(a, c2):
    bars = ''.join(
        f'<rect x="{x}" y="{y}" width="30" height="{232 - y}" rx="7" fill="#fff" fill-opacity="{o}"/>'
        for x, y, o in [(92, 176, '.55'), (134, 140, '.8'), (176, 160, '.65'), (218, 118, '.9')]
    )
    return bars + f'''<path d="M80 236h170" {S}/>
<path d="M98 150l46-38 42 18 52-50" stroke="{a}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
<circle cx="238" cy="80" r="9" fill="{a}"/>'''


def financas(a, c2):
    coins = ''.join(
        f'<ellipse cx="124" cy="{y}" rx="50" ry="16" fill="{a}" stroke="{c2}" stroke-width="5"/>'
        for y in [228, 204, 180, 156, 132]
    )
    return f'''<path d="M74 228v-96M174 228v-96" stroke="{c2}" stroke-width="5"/>''' + coins + f'''
<path d="M190 214l18-34 18 12 26-56" {S} fill="none"/><path d="M236 134h18v18" {S} fill="none"/>'''


def contabilidade(a, c2):
    rows = ''.join(f'<path d="M110 {y}h38M174 {y}h38" stroke="#fff" stroke-opacity=".75" stroke-width="6" stroke-linecap="round"/>' for y in [146, 170, 194])
    return f'''<rect x="92" y="80" width="136" height="164" rx="14" {S} {SOFT}/>
<path d="M92 120h136M160 120v124" stroke="#fff" stroke-width="6"/>''' + rows + f'''
<path d="M110 222h38M174 222h38" stroke="{a}" stroke-width="7" stroke-linecap="round"/>
<path d="M122 100h14M184 100h14" stroke="{a}" stroke-width="6" stroke-linecap="round"/>'''


def logica(a, c2):
    return f'''<path d="M110 122 210 122 160 208Z" stroke="#fff" stroke-opacity=".55" stroke-width="5" fill="none"/>
<circle cx="110" cy="122" r="28" fill="{c2}" {S}/><circle cx="210" cy="122" r="28" fill="{c2}" {S}/><circle cx="160" cy="208" r="28" fill="{a}" {S}/>
<path d="M98 132l12-20 12 20M198 112l12 20 12-20" {st(6)} fill="none"/>
<path d="M146 204h28v12" stroke="{c2}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'''


def programacao(a, c2):
    return f'''<rect x="72" y="88" width="176" height="146" rx="16" {S} {SOFT}/>
<path d="M72 118h176" stroke="#fff" stroke-width="6"/>
<circle cx="92" cy="103" r="5" fill="#fff"/><circle cx="108" cy="103" r="5" fill="#fff"/><circle cx="124" cy="103" r="5" fill="{a}"/>
<path d="M132 150l-24 24 24 24M188 150l24 24-24 24" {S} fill="none"/>
<path d="M170 144l-20 60" stroke="{a}" stroke-width="8" stroke-linecap="round"/>'''


def dados(a, c2):
    return f'''<path d="M98 96v128c0 11 28 20 62 20s62-9 62-20V96" {S} {SOFT}/>
<ellipse cx="160" cy="96" rx="62" ry="20" {S} fill="#fff" fill-opacity=".3"/>
<path d="M98 140c0 11 28 20 62 20s62-9 62-20M98 182c0 11 28 20 62 20s62-9 62-20" {st(6)} fill="none"/>
<circle cx="194" cy="176" r="6" fill="{a}"/><circle cx="194" cy="218" r="6" fill="{a}"/><circle cx="176" cy="218" r="6" fill="#fff"/>'''


def redes(a, c2):
    nodes = [(92, 100), (228, 100), (92, 220), (228, 220), (160, 72)]
    lines = ''.join(f'<path d="M160 160L{x} {y}" stroke="#fff" stroke-opacity=".7" stroke-width="6" stroke-linecap="round"/>' for x, y in nodes)
    circles = ''.join(f'<circle cx="{x}" cy="{y}" r="16" fill="#fff"/>' for x, y in nodes)
    return lines + '<path d="M92 100 92 220M228 100 228 220" stroke="#fff" stroke-opacity=".35" stroke-width="4" stroke-dasharray="4 10" stroke-linecap="round"/>' + circles + f'<circle cx="160" cy="160" r="26" fill="{a}" stroke="#fff" stroke-width="6"/>'


def informatica(a, c2):
    return f'''<rect x="94" y="92" width="132" height="94" rx="12" {S} {SOFT}/>
<path d="M74 206h172l-14 26H88Z" {S} fill="#fff" fill-opacity=".3"/>
<path d="M114 120h56M114 140h80M114 160h40" stroke="{a}" stroke-width="7" stroke-linecap="round"/>
<path d="M146 220h28" stroke="{c2}" stroke-width="5" stroke-linecap="round"/>'''


def linguagens(a, c2):
    return f'''<path d="M160 112c-24-14-52-16-76-8v118c24-8 52-6 76 8Z" {S} {SOFT}/>
<path d="M160 112c24-14 52-16 76-8v118c-24-8-52-6-76 8Z" {S} {SOFT}/>
<path d="M102 138h40M102 160h40M102 182h30" stroke="#fff" stroke-opacity=".8" stroke-width="6" stroke-linecap="round"/>
<path d="M178 138h40M178 160h40M178 182h30" stroke="{a}" stroke-width="6" stroke-linecap="round"/>'''


def literatura(a, c2):
    return f'''<path d="M232 76c-58 6-104 64-112 140 48-18 98-70 112-140Z" {S} {SOFT}/>
<path d="M104 240 214 100" {S}/>
<path d="M150 170l-22-6M174 140l-22-8M196 112l-18-8" stroke="#fff" stroke-opacity=".6" stroke-width="5" stroke-linecap="round"/>
<circle cx="98" cy="246" r="10" fill="{a}"/><path d="M76 252c10 4 22 4 32-2" stroke="{a}" stroke-width="5" stroke-linecap="round" fill="none"/>'''


def ingles(a, c2):
    return f'''<path d="M96 92h86a18 18 0 0 1 18 18v36a18 18 0 0 1-18 18h-52l-28 22v-22h-6a18 18 0 0 1-18-18v-36a18 18 0 0 1 18-18Z" {S} {SOFT}/>
<path d="M100 118h62M100 140h44" stroke="#fff" stroke-width="7" stroke-linecap="round"/>
<path d="M150 158h76a18 18 0 0 1 18 18v32a18 18 0 0 1-18 18h-4v20l-26-20h-46a18 18 0 0 1-18-18v-32a18 18 0 0 1 18-18Z" fill="{a}" stroke="#fff" stroke-width="6" stroke-linejoin="round"/>
<path d="M156 184h58M156 204h36" stroke="{c2}" stroke-width="7" stroke-linecap="round"/>'''


def redacao(a, c2):
    lines = ''.join(f'<path d="M108 {y}h{w}" stroke="#fff" stroke-opacity=".8" stroke-width="6" stroke-linecap="round"/>' for y, w in [(116, 80), (140, 80), (164, 80), (188, 48)])
    return f'<rect x="88" y="80" width="124" height="160" rx="12" {S} {SOFT}/>' + lines + f'''
<g transform="rotate(40 214 196)"><rect x="200" y="122" width="28" height="104" rx="5" fill="{a}" stroke="#fff" stroke-width="5"/>
<path d="M200 226l14 26 14-26Z" fill="#fff"/><path d="M200 140h28" stroke="{c2}" stroke-width="4"/></g>'''


def historia(a, c2):
    cols = ''.join(f'<path d="M{x} 138v66" stroke="#fff" stroke-width="12" stroke-linecap="round"/>' for x in [106, 142, 178, 214])
    return f'''<path d="M82 126 160 84l78 42Z" {S} {SOFT}/>
<circle cx="160" cy="110" r="8" fill="{a}"/>''' + cols + f'''
<path d="M88 214h144M78 234h164" {S}/>'''


def geografia(a, c2):
    return f'''<circle cx="152" cy="170" r="72" {S} {SOFT}/>
<ellipse cx="152" cy="170" rx="30" ry="72" stroke="#fff" stroke-opacity=".7" stroke-width="5" fill="none"/>
<path d="M80 170h144M90 134h124M90 206h124" stroke="#fff" stroke-opacity=".7" stroke-width="5" fill="none"/>
<path d="M214 140c-16-18-24-30-24-42a24 24 0 0 1 48 0c0 12-8 24-24 42Z" fill="{a}" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>
<circle cx="214" cy="98" r="8" fill="{c2}"/>'''


def filosofia(a, c2):
    return f'''<circle cx="168" cy="136" r="62" {S} {SOFT}/>
<circle cx="110" cy="210" r="14" {st(6)} {SOFT}/><circle cx="88" cy="240" r="8" fill="#fff"/>
<path d="M148 118a20 20 0 1 1 28 18c-7 4-8 9-8 18" stroke="{a}" stroke-width="10" stroke-linecap="round" fill="none"/>
<circle cx="168" cy="176" r="7" fill="{a}"/>'''


def sociologia(a, c2):
    return f'''<path d="M70 236c0-34 16-56 38-56s38 22 38 56Z" fill="#fff" fill-opacity=".45"/>
<path d="M174 236c0-34 16-56 38-56s38 22 38 56Z" fill="#fff" fill-opacity=".45"/>
<circle cx="108" cy="150" r="20" fill="#fff" fill-opacity=".6"/><circle cx="212" cy="150" r="20" fill="#fff" fill-opacity=".6"/>
<path d="M112 240c0-44 20-72 48-72s48 28 48 72Z" fill="{a}"/>
<circle cx="160" cy="126" r="26" fill="#fff"/>'''


def fisica(a, c2):
    orbits = ''.join(f'<ellipse cx="160" cy="160" rx="80" ry="30" transform="rotate({r} 160 160)" stroke="#fff" stroke-width="6" fill="none"/>' for r in [0, 60, 120])
    return orbits + f'''<circle cx="160" cy="160" r="18" fill="{a}" stroke="#fff" stroke-width="5"/>
<circle cx="240" cy="160" r="8" fill="#fff"/><circle cx="120" cy="91" r="8" fill="#fff"/><circle cx="120" cy="229" r="8" fill="{a}"/>'''


def eletricidade(a, c2):
    return f'''<path d="M80 110h40v-24M240 210h-40v24M80 210h28M240 110h-28" stroke="#fff" stroke-opacity=".6" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
<circle cx="120" cy="80" r="7" fill="#fff"/><circle cx="200" cy="240" r="7" fill="#fff"/><circle cx="74" cy="210" r="7" fill="#fff"/><circle cx="246" cy="110" r="7" fill="#fff"/>
<path d="M178 70 114 172h44l-14 78 68-108h-44l18-72Z" fill="{a}" stroke="#fff" stroke-width="6" stroke-linejoin="round"/>'''


def quimica(a, c2):
    return f'''<path d="M106 196h108l14 26c4 8-1 16-10 16H102c-9 0-14-8-10-16Z" fill="{a}"/>
<path d="M140 84v58l-46 80c-5 9 1 18 11 18h110c10 0 16-9 11-18l-46-80V84" {S} {SOFT}/>
<path d="M128 84h64" {S}/>
<circle cx="150" cy="176" r="6" fill="#fff"/><circle cx="172" cy="160" r="4" fill="#fff"/><circle cx="160" cy="216" r="6" fill="#fff" fill-opacity=".8"/>'''


def biologia(a, c2):
    def strand(phase):
        pts = []
        for i in range(0, 41):
            t = i / 40
            y = 76 + t * 168
            x = 160 + 56 * math.sin(t * 2 * math.pi * 1.25 + phase)
            pts.append(f'{x:.1f} {y:.1f}')
        return 'M' + 'L'.join(pts)

    rungs = []
    for i in range(1, 12):
        t = i / 12
        y = 76 + t * 168
        x1 = 160 + 56 * math.sin(t * 2 * math.pi * 1.25)
        x2 = 160 + 56 * math.sin(t * 2 * math.pi * 1.25 + math.pi)
        if abs(x1 - x2) > 14:
            rungs.append(f'<path d="M{x1:.1f} {y:.1f}H{x2:.1f}" stroke="{a}" stroke-width="5" stroke-linecap="round"/>')
    return ''.join(rungs) + f'<path d="{strand(0)}" {S} fill="none"/><path d="{strand(math.pi)}" stroke="#fff" stroke-opacity=".7" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'


def saude(a, c2):
    return f'''<path d="M160 230c-70-44-82-104-46-126 22-13 38-4 46 10 8-14 24-23 46-10 36 22 24 82-46 126Z" {S} {SOFT}/>
<path d="M76 166h46l14-30 20 58 16-42 10 14h62" stroke="{a}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'''


def direito(a, c2):
    return f'''<path d="M160 92v134M118 234h84M94 118h132" {S}/>
<path d="M94 118 72 176M94 118l22 58M226 118l-22 58M226 118l22 58" stroke="#fff" stroke-opacity=".75" stroke-width="4" stroke-linecap="round"/>
<path d="M66 176h56a28 18 0 0 1-56 0Z" fill="{a}" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>
<path d="M198 176h56a28 18 0 0 1-56 0Z" fill="#fff" fill-opacity=".85"/>
<circle cx="160" cy="88" r="10" fill="{a}" stroke="#fff" stroke-width="4"/>'''


def seguranca(a, c2):
    return f'''<path d="M96 192c0-56 28-86 64-86s64 30 64 86Z" fill="{a}" stroke="#fff" stroke-width="7" stroke-linejoin="round"/>
<path d="M146 108v-6h28v6M146 108v52M174 108v52" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
<path d="M78 196h164" stroke="#fff" stroke-width="16" stroke-linecap="round"/>'''


def engenharia(a, c2):
    cx, cy, ro, ri, n = 140, 168, 64, 50, 9
    pts = []
    for k in range(n):
        base = 2 * math.pi * k / n
        for off, r in [(-0.17, ri), (-0.11, ro), (0.11, ro), (0.17, ri)]:
            ang = base + off
            pts.append(f'{cx + r * math.cos(ang):.1f} {cy + r * math.sin(ang):.1f}')
    gear = 'M' + 'L'.join(pts) + 'Z'
    return f'''<path d="{gear}" fill="#fff" fill-opacity=".25" stroke="#fff" stroke-width="6" stroke-linejoin="round"/>
<circle cx="{cx}" cy="{cy}" r="18" fill="{c2}" stroke="#fff" stroke-width="6"/>
<path d="M188 104 248 232H188Z" fill="{a}" fill-opacity=".95" stroke="#fff" stroke-width="6" stroke-linejoin="round"/>
<path d="M188 132h12M188 160h18M188 188h12M188 216h18" stroke="{c2}" stroke-width="4" stroke-linecap="round"/>'''


def gestao(a, c2):
    return f'''<path d="M160 120v26M100 146h120M100 146v20M160 146v20M220 146v20M160 202v16" stroke="#fff" stroke-opacity=".8" stroke-width="5" stroke-linecap="round" fill="none"/>
<rect x="132" y="82" width="56" height="38" rx="10" fill="{a}" stroke="#fff" stroke-width="5"/>
<rect x="76" y="166" width="48" height="36" rx="9" fill="#fff" fill-opacity=".85"/>
<rect x="136" y="166" width="48" height="36" rx="9" fill="#fff" fill-opacity=".85"/>
<rect x="196" y="166" width="48" height="36" rx="9" fill="#fff" fill-opacity=".85"/>
<rect x="140" y="218" width="40" height="28" rx="8" fill="#fff" fill-opacity=".5"/>'''


def pesquisa(a, c2):
    lines = ''.join(f'<path d="M104 {y}h{w}" stroke="#fff" stroke-opacity=".75" stroke-width="6" stroke-linecap="round"/>' for y, w in [(112, 70), (134, 70), (156, 46), (178, 56)])
    return f'<rect x="84" y="80" width="112" height="150" rx="12" {S} {SOFT}/>' + lines + f'''
<circle cx="196" cy="182" r="36" fill="{c2}" fill-opacity=".5" stroke="#fff" stroke-width="9"/>
<path d="M222 208l26 26" stroke="{a}" stroke-width="14" stroke-linecap="round"/>
<path d="M180 168a18 18 0 0 1 18-6" stroke="{a}" stroke-width="5" stroke-linecap="round" fill="none"/>'''


def geral(a, c2):
    return f'''<rect x="92" y="100" width="36" height="132" rx="7" fill="#fff" fill-opacity=".9"/>
<rect x="134" y="84" width="32" height="148" rx="7" fill="{a}"/>
<g transform="rotate(14 192 232)"><rect x="174" y="96" width="36" height="136" rx="7" fill="#fff" fill-opacity=".45" stroke="#fff" stroke-width="5"/></g>
<path d="M100 124h20M100 136h20M142 108h16" stroke="{c2}" stroke-width="4" stroke-linecap="round"/>
<path d="M76 236h168" {S}/>'''


PALETTES = {
    # chave: (cor clara, cor escura, destaque)
    'matematica': ('#6366F1', '#312E81', '#FDE68A', matematica),
    'geometria': ('#A855F7', '#581C87', '#FDE68A', geometria),
    'calculo': ('#0EA5E9', '#0C4A6E', '#FDE68A', calculo),
    'algebra': ('#C026D3', '#701A75', '#FDE68A', algebra),
    'estatistica': ('#06B6D4', '#164E63', '#FDE68A', estatistica),
    'financas': ('#CA8A04', '#713F12', '#FEF3C7', financas),
    'contabilidade': ('#0F766E', '#042F2E', '#FDE68A', contabilidade),
    'logica': ('#F59E0B', '#92400E', '#FEF3C7', logica),
    'programacao': ('#334155', '#0F172A', '#4ADE80', programacao),
    'dados': ('#0284C7', '#082F49', '#FDE68A', dados),
    'redes': ('#4F46E5', '#1E1B4B', '#67E8F9', redes),
    'informatica': ('#475569', '#1E293B', '#38BDF8', informatica),
    'linguagens': ('#F43F5E', '#881337', '#FDE68A', linguagens),
    'literatura': ('#BE185D', '#500724', '#FDE68A', literatura),
    'ingles': ('#EF4444', '#7F1D1D', '#FDE68A', ingles),
    'redacao': ('#EC4899', '#831843', '#FDE68A', redacao),
    'historia': ('#D97706', '#78350F', '#FEF3C7', historia),
    'geografia': ('#16A34A', '#14532D', '#FDE68A', geografia),
    'filosofia': ('#7C3AED', '#2E1065', '#FDE68A', filosofia),
    'sociologia': ('#F97316', '#7C2D12', '#FEF3C7', sociologia),
    'fisica': ('#2563EB', '#172554', '#FDE68A', fisica),
    'eletricidade': ('#1E293B', '#020617', '#FACC15', eletricidade),
    'quimica': ('#10B981', '#064E3B', '#FDE68A', quimica),
    'biologia': ('#65A30D', '#1A2E05', '#FDE68A', biologia),
    'saude': ('#E11D48', '#4C0519', '#FECDD3', saude),
    'direito': ('#78716C', '#1C1917', '#FCD34D', direito),
    'seguranca': ('#EA580C', '#431407', '#FACC15', seguranca),
    'engenharia': ('#64748B', '#0F172A', '#FB923C', engenharia),
    'gestao': ('#0EA5E9', '#082F49', '#FDE68A', gestao),
    'pesquisa': ('#8B5CF6', '#3B0764', '#FDE68A', pesquisa),
    'geral': ('#4338CA', '#1E1B4B', '#FDE68A', geral),
}

for key, (c1, c2, accent, fn) in PALETTES.items():
    (OUT / f'{key}.svg').write_text(frame(c1, c2, fn(accent, c2)))
print(len(PALETTES), 'arquivos em', OUT)
