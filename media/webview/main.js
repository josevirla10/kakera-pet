(function () {
  'use strict';

  const vscode = acquireVsCodeApi();
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const appEl = document.getElementById('app');
  const stageEl = document.getElementById('pet-stage');
  const charLayer = document.getElementById('character-layer');
  const shardLayer = document.getElementById('shard-layer');
  const fxLayer = document.getElementById('fx-layer');
  const bubbleEl = document.getElementById('speech-bubble');
  const speechTextEl = document.getElementById('speech-text');
  const stateLabelEl = document.getElementById('state-label');
  const verbLineEl = document.getElementById('verb-line');
  const metaLineEl = document.getElementById('meta-line');

  let character = null;
  let bubbleTimer = null;
  let verbTimer = null;
  let activeVerbPool = [];
  let lastVerbIndex = -1;
  let lastVerbState = null;
  let spriteTimer = null;
  let activeSpriteKey = null;
  let lastClickNonce = 0;

  const ACTIVE_VERB_STATES = new Set(['thinking', 'coding', 'reading', 'terminal', 'searching']);
  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  function svgEl(tag, attrs, parent) {
    const el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, String(v));
      }
    }
    if (parent) {
      parent.appendChild(el);
    }
    return el;
  }

  function clearEl(el) {
    while (el.firstChild) {
      el.removeChild(el.firstChild);
    }
  }

  function isDevVariant() {
    return character && character.placeholderVariant === 'dev';
  }

  function getPaletteColor(key, fallback) {
    return (character && character.palette && character.palette[key]) || fallback;
  }

  function applyPaletteVars() {
    if (!character || !character.palette) {
      return;
    }
    const p = character.palette;
    const root = document.documentElement.style;
    if (p.hair) root.setProperty('--k-hair', p.hair);
    if (p.crystal) root.setProperty('--k-crystal', p.crystal);
    if (p.crystalShadow) root.setProperty('--k-crystal-shadow', p.crystalShadow);
    if (p.crystalHighlight) root.setProperty('--k-crystal-highlight', p.crystalHighlight);
    if (p.jacket) root.setProperty('--k-jacket', p.jacket);
    if (p.shorts) root.setProperty('--k-shorts', p.shorts);
    if (p.alert) root.setProperty('--k-alert', p.alert);
    if (p.error) root.setProperty('--k-error', p.error);
    if (p.ink) root.setProperty('--k-ink', p.ink);
    if (p.crystal) root.setProperty('--k-accent', p.crystal);
  }

  function createShardSvg(variant) {
    const dev = isDevVariant();
    const isAlert = variant === 'alert';
    const isError = variant === 'error';
    const isHappy = variant === 'happy';

    const mainFill = isAlert
      ? getPaletteColor('alert', '#F5A641')
      : isHappy
        ? getPaletteColor('crystalHighlight', '#D8A9FF')
        : getPaletteColor('crystal', '#B86CFF');
    const darkFill = isAlert
      ? '#C97518'
      : getPaletteColor('crystalShadow', '#7F77DD');
    const lightFill = isAlert
      ? '#FFE1A3'
      : getPaletteColor('hairTip', '#4DA3FF');
    const stroke = getPaletteColor('ink', '#2A2240');

    const svg = svgEl('svg', { viewBox: '0 0 64 64', fill: 'none' });
    if (dev || character?.placeholderVariant === 'aoi' || character?.placeholderVariant === 'haru' || character?.placeholderVariant === 'sora' || character?.placeholderVariant === 'rin') {
      // Fragmento triangular facetado
      svgEl('polygon', {
        points: '18,8 56,32 18,56',
        fill: mainFill,
        stroke: stroke,
        'stroke-width': '3',
        'stroke-linejoin': 'round'
      }, svg);
      svgEl('polygon', { points: '18,8 56,32 30,32', fill: lightFill, opacity: '0.88' }, svg);
      svgEl('polygon', { points: '30,32 56,32 18,56', fill: darkFill, opacity: '0.82' }, svg);
      svgEl('polygon', { points: '24,20 42,32 24,44', fill: '#F5F5FF', opacity: '0.68' }, svg);
    } else {
      svgEl('polygon', {
        points: '32,5 50,24 32,59 14,24',
        fill: mainFill,
        stroke: stroke,
        'stroke-width': '3',
        'stroke-linejoin': 'round'
      }, svg);
      svgEl('polygon', { points: '32,5 50,24 32,27', fill: lightFill, opacity: '0.9' }, svg);
      svgEl('polygon', { points: '32,27 50,24 32,59', fill: darkFill, opacity: '0.78' }, svg);
      svgEl('polygon', { points: '32,5 14,24 32,27', fill: lightFill, opacity: '0.52' }, svg);
    }
    if (isError) {
      svgEl('path', {
        d: 'M24 19 L34 31 L27 39 L37 50',
        stroke: stroke,
        'stroke-width': '2.6',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round'
      }, svg);
    }
    return svg;
  }

  function createDevCharacterSvg(state) {
    const svg = svgEl('svg', { viewBox: '0 0 240 240', fill: 'none' });
    const hair = '#2A2240';
    const hairTip = '#4DA3FF';
    const violet = '#B86CFF';
    const indigo = '#7F77DD';
    const hoodie = '#F5F5FF';
    const skin = '#FFEAE4';
    const blush = '#F5AFC4';
    const ink = '#2A2240';

    // Pelo trasero oscuro con puntas azul eléctrico y violeta
    svgEl('path', {
      d: 'M62 94 C56 126, 52 148, 60 158 L76 144 L86 158 L154 158 L164 144 L180 158 C188 148, 184 126, 178 94 Z',
      fill: hair,
      stroke: ink,
      'stroke-width': '4',
      'stroke-linejoin': 'round'
    }, svg);
    svgEl('path', { d: 'M59 156 L66 136 L77 148 L72 158 Z', fill: hairTip, stroke: ink, 'stroke-width': '2.4', 'stroke-linejoin': 'round' }, svg);
    svgEl('path', { d: 'M78 158 L84 139 L95 149 L90 160 Z', fill: violet, stroke: ink, 'stroke-width': '2.4', 'stroke-linejoin': 'round' }, svg);
    svgEl('path', { d: 'M162 158 L156 139 L145 149 L150 160 Z', fill: violet, stroke: ink, 'stroke-width': '2.4', 'stroke-linejoin': 'round' }, svg);
    svgEl('path', { d: 'M181 156 L174 136 L163 148 L168 158 Z', fill: hairTip, stroke: ink, 'stroke-width': '2.4', 'stroke-linejoin': 'round' }, svg);

    // Piernas y zapatillas blancas/violeta
    svgEl('rect', { x: '98', y: '188', width: '16', height: '24', rx: '7', fill: skin, stroke: ink, 'stroke-width': '3.5' }, svg);
    svgEl('rect', { x: '126', y: '188', width: '16', height: '24', rx: '7', fill: skin, stroke: ink, 'stroke-width': '3.5' }, svg);
    [94, 124].forEach((x) => {
      svgEl('rect', { x: String(x), y: '207', width: '24', height: '14', rx: '6', fill: hoodie, stroke: ink, 'stroke-width': '3.5' }, svg);
      svgEl('rect', { x: String(x + 2), y: '215', width: '20', height: '5', rx: '2.5', fill: indigo }, svg);
      svgEl('rect', { x: String(x + 6), y: '209', width: '12', height: '4', rx: '2', fill: violet }, svg);
    });

    // Short / pollera oscura
    svgEl('path', {
      d: 'M90 174 H150 L154 193 H86 Z',
      fill: hair,
      stroke: ink,
      'stroke-width': '3.5',
      'stroke-linejoin': 'round'
    }, svg);

    // Buzo oversize blanco lavanda con rayas violeta y </>
    svgEl('path', {
      d: 'M86 134 C80 146, 78 162, 80 180 H160 C162 162, 160 146, 154 134 Z',
      fill: hoodie,
      stroke: ink,
      'stroke-width': '4',
      'stroke-linejoin': 'round'
    }, svg);
    svgEl('rect', { x: '94', y: '136', width: '6', height: '42', rx: '3', fill: indigo }, svg);
    svgEl('rect', { x: '140', y: '136', width: '6', height: '42', rx: '3', fill: indigo }, svg);
    const codeText = svgEl('text', {
      x: '120',
      y: '166',
      'text-anchor': 'middle',
      fill: indigo,
      'font-family': 'monospace',
      'font-size': '15',
      'font-weight': '800'
    }, svg);
    codeText.textContent = '</>';

    // Brazos según estado
    if (state === 'error') {
      svgEl('path', { d: 'M84 144 C62 134, 60 104, 76 90', stroke: hoodie, 'stroke-width': '16', 'stroke-linecap': 'round' }, svg);
      svgEl('path', { d: 'M84 144 C62 134, 60 104, 76 90', stroke: ink, 'stroke-width': '4', 'stroke-linecap': 'round', fill: 'none', opacity: '0.85' }, svg);
      svgEl('circle', { cx: '76', cy: '89', r: '7', fill: skin, stroke: ink, 'stroke-width': '3' }, svg);
      svgEl('path', { d: 'M156 144 C178 134, 180 104, 164 90', stroke: hoodie, 'stroke-width': '16', 'stroke-linecap': 'round' }, svg);
      svgEl('path', { d: 'M156 144 C178 134, 180 104, 164 90', stroke: ink, 'stroke-width': '4', 'stroke-linecap': 'round', fill: 'none', opacity: '0.85' }, svg);
      svgEl('circle', { cx: '164', cy: '89', r: '7', fill: skin, stroke: ink, 'stroke-width': '3' }, svg);
    } else if (state === 'greeting' || state === 'needs_you') {
      svgEl('path', { d: 'M84 144 L69 168', stroke: hoodie, 'stroke-width': '14', 'stroke-linecap': 'round' }, svg);
      svgEl('circle', { cx: '68', cy: '170', r: '6', fill: skin, stroke: ink, 'stroke-width': '3' }, svg);
      svgEl('path', { d: 'M156 144 C172 132, 182 116, 178 102', stroke: hoodie, 'stroke-width': '14', 'stroke-linecap': 'round' }, svg);
      svgEl('circle', { cx: '178', cy: '100', r: '7', fill: skin, stroke: ink, 'stroke-width': '3' }, svg);
    } else {
      svgEl('path', { d: 'M84 144 L71 169', stroke: hoodie, 'stroke-width': '14', 'stroke-linecap': 'round' }, svg);
      svgEl('circle', { cx: '70', cy: '171', r: '6', fill: skin, stroke: ink, 'stroke-width': '3' }, svg);
      svgEl('path', { d: 'M156 144 L169 169', stroke: hoodie, 'stroke-width': '14', 'stroke-linecap': 'round' }, svg);
      svgEl('circle', { cx: '170', cy: '171', r: '6', fill: skin, stroke: ink, 'stroke-width': '3' }, svg);
    }

    // Cabeza
    svgEl('circle', { cx: '120', cy: '88', r: '47', fill: skin, stroke: ink, 'stroke-width': '4' }, svg);
    svgEl('ellipse', { cx: '92', cy: '105', rx: '7', ry: '4', fill: blush, opacity: '0.62' }, svg);
    svgEl('ellipse', { cx: '148', cy: '105', rx: '7', ry: '4', fill: blush, opacity: '0.62' }, svg);

    // Ojos violeta brillantes
    if (state === 'sleep') {
      svgEl('path', { d: 'M90 96 Q99 102 108 96', stroke: ink, 'stroke-width': '3.5', 'stroke-linecap': 'round', fill: 'none' }, svg);
      svgEl('path', { d: 'M132 96 Q141 102 150 96', stroke: ink, 'stroke-width': '3.5', 'stroke-linecap': 'round', fill: 'none' }, svg);
    } else if (state === 'error') {
      svgEl('circle', { cx: '99', cy: '94', r: '10', fill: '#FFFFFF', stroke: ink, 'stroke-width': '3' }, svg);
      svgEl('circle', { cx: '141', cy: '94', r: '10', fill: '#FFFFFF', stroke: ink, 'stroke-width': '3' }, svg);
      svgEl('circle', { cx: '99', cy: '94', r: '3.5', fill: indigo }, svg);
      svgEl('circle', { cx: '141', cy: '94', r: '3.5', fill: indigo }, svg);
    } else if (state === 'happy' || state === 'celebrate') {
      svgEl('path', { d: 'M89 96 Q99 84 109 96', stroke: ink, 'stroke-width': '3.8', 'stroke-linecap': 'round', fill: 'none' }, svg);
      svgEl('path', { d: 'M131 96 Q141 84 151 96', stroke: ink, 'stroke-width': '3.8', 'stroke-linecap': 'round', fill: 'none' }, svg);
    } else {
      const drawEye = (cx) => {
        svgEl('ellipse', { cx: String(cx), cy: '95', rx: '9', ry: '10.5', fill: hair, stroke: ink, 'stroke-width': '2.5' }, svg);
        svgEl('ellipse', { cx: String(cx), cy: '97', rx: '7.5', ry: '7.5', fill: violet }, svg);
        svgEl('circle', { cx: String(cx - 2.5), cy: '91', r: '3.2', fill: '#FFFFFF' }, svg);
        svgEl('circle', { cx: String(cx + 3.2), cy: '100', r: '2.2', fill: '#E6D9FF' }, svg);
      };
      drawEye(99);
      if (state === 'greeting') {
        svgEl('path', { d: 'M132 95 Q141 88 150 95', stroke: ink, 'stroke-width': '3.6', 'stroke-linecap': 'round', fill: 'none' }, svg);
      } else {
        drawEye(141);
      }
    }

    // Boca
    if (state === 'error') {
      svgEl('ellipse', { cx: '120', cy: '115', rx: '9', ry: '7', fill: '#D16D78', stroke: ink, 'stroke-width': '2.6' }, svg);
    } else if (state === 'happy' || state === 'celebrate' || state === 'greeting') {
      svgEl('path', { d: 'M111 111 Q120 124 129 111 Z', fill: '#E8838F', stroke: ink, 'stroke-width': '2.6', 'stroke-linejoin': 'round' }, svg);
    } else if (state === 'thinking' || state === 'searching') {
      svgEl('path', { d: 'M115 113 Q120 111 125 114', stroke: ink, 'stroke-width': '3', 'stroke-linecap': 'round', fill: 'none' }, svg);
    } else if (state === 'sleep') {
      svgEl('circle', { cx: '121', cy: '114', r: '3.2', fill: '#E8838F', stroke: ink, 'stroke-width': '2' }, svg);
    } else if (state === 'needs_you') {
      svgEl('circle', { cx: '120', cy: '113', r: '4.5', fill: '#E8838F', stroke: ink, 'stroke-width': '2.4' }, svg);
    } else {
      svgEl('path', { d: 'M113 111 Q120 118 127 111', stroke: ink, 'stroke-width': '3', 'stroke-linecap': 'round', fill: 'none' }, svg);
    }

    // Flequillo oscuro
    svgEl('path', {
      d: 'M70 84 C70 46, 170 46, 170 84 C162 72, 152 68, 146 80 C138 66, 128 66, 122 83 C114 66, 102 66, 94 82 C88 70, 78 72, 70 84 Z',
      fill: hair,
      stroke: ink,
      'stroke-width': '4',
      'stroke-linejoin': 'round'
    }, svg);

    // Vincha y auriculares blancos con triángulo violeta
    svgEl('path', {
      d: 'M69 92 C66 34, 174 34, 171 92',
      stroke: hoodie,
      'stroke-width': '11',
      'stroke-linecap': 'round',
      fill: 'none'
    }, svg);
    svgEl('path', {
      d: 'M69 92 C66 34, 174 34, 171 92',
      stroke: ink,
      'stroke-width': '3.4',
      'stroke-linecap': 'round',
      fill: 'none'
    }, svg);
    // Copa izquierda
    svgEl('ellipse', { cx: '66', cy: '94', rx: '12', ry: '17', fill: hoodie, stroke: ink, 'stroke-width': '3.5' }, svg);
    svgEl('polygon', { points: '61,88 71,94 61,100', fill: violet, stroke: ink, 'stroke-width': '1.6', 'stroke-linejoin': 'round' }, svg);
    // Copa derecha
    svgEl('ellipse', { cx: '174', cy: '94', rx: '12', ry: '17', fill: hoodie, stroke: ink, 'stroke-width': '3.5' }, svg);
    svgEl('polygon', { points: '179,88 169,94 179,100', fill: violet, stroke: ink, 'stroke-width': '1.6', 'stroke-linejoin': 'round' }, svg);

    // Hebilla triangular azul eléctrico
    svgEl('polygon', {
      points: '149,59 162,67 148,73',
      fill: hairTip,
      stroke: ink,
      'stroke-width': '2.4',
      'stroke-linejoin': 'round'
    }, svg);
    svgEl('polygon', { points: '151,63 157,67 151,70', fill: '#E6F4FF', opacity: '0.85' }, svg);

    return svg;
  }

  function createCrewCharacterSvg(state, variant) {
    const svg = svgEl('svg', { viewBox: '0 0 240 240', fill: 'none' });
    const hair = getPaletteColor('hair', '#2A2240');
    const hairTip = getPaletteColor('hairTip', '#4DA3FF');
    const crystal = getPaletteColor('crystal', '#B86CFF');
    const shadow = getPaletteColor('crystalShadow', '#7F77DD');
    const accent = getPaletteColor('accent', '#4DA3FF');
    const jacket = getPaletteColor('jacket', '#F5F5FF');
    const shorts = getPaletteColor('shorts', '#2A2240');
    const skin = '#FFEAE4';
    const blush = '#F5AFC4';
    const ink = getPaletteColor('ink', '#2A2240');

    // Accesorios traseros según personaje (moños de Haru/Rin, coletas de Sora)
    if (variant === 'haru' || variant === 'rin') {
      svgEl('circle', { cx: '78', cy: '54', r: '18', fill: hair, stroke: ink, 'stroke-width': '3.5' }, svg);
      svgEl('circle', { cx: '162', cy: '54', r: '18', fill: hair, stroke: ink, 'stroke-width': '3.5' }, svg);
      svgEl('circle', { cx: '78', cy: '54', r: '9', fill: hairTip, opacity: '0.55' }, svg);
      svgEl('circle', { cx: '162', cy: '54', r: '9', fill: hairTip, opacity: '0.55' }, svg);
    } else if (variant === 'sora') {
      svgEl('path', { d: 'M68 78 C36 96, 30 144, 48 168 C62 152, 72 134, 76 110 Z', fill: hair, stroke: ink, 'stroke-width': '3.8', 'stroke-linejoin': 'round' }, svg);
      svgEl('path', { d: 'M172 78 C204 96, 210 144, 192 168 C178 152, 168 134, 164 110 Z', fill: hair, stroke: ink, 'stroke-width': '3.8', 'stroke-linejoin': 'round' }, svg);
      svgEl('polygon', { points: '58,66 78,56 76,78', fill: crystal, stroke: ink, 'stroke-width': '2.8', 'stroke-linejoin': 'round' }, svg);
      svgEl('polygon', { points: '182,66 162,56 164,78', fill: crystal, stroke: ink, 'stroke-width': '2.8', 'stroke-linejoin': 'round' }, svg);
    } else if (variant === 'aoi') {
      // Orejas de gato en la capucha
      svgEl('polygon', { points: '70,64 82,26 104,52', fill: jacket, stroke: ink, 'stroke-width': '3.6', 'stroke-linejoin': 'round' }, svg);
      svgEl('polygon', { points: '78,56 84,36 96,50', fill: crystal }, svg);
      svgEl('polygon', { points: '170,64 158,26 136,52', fill: jacket, stroke: ink, 'stroke-width': '3.6', 'stroke-linejoin': 'round' }, svg);
      svgEl('polygon', { points: '162,56 156,36 144,50', fill: crystal }, svg);
    }

    // Pelo trasero con puntas de color
    svgEl('path', {
      d: 'M62 94 C56 126, 52 148, 60 158 L76 144 L86 158 L154 158 L164 144 L180 158 C188 148, 184 126, 178 94 Z',
      fill: hair,
      stroke: ink,
      'stroke-width': '4',
      'stroke-linejoin': 'round'
    }, svg);
    svgEl('path', { d: 'M59 156 L66 136 L77 148 L72 158 Z', fill: hairTip, stroke: ink, 'stroke-width': '2.4', 'stroke-linejoin': 'round' }, svg);
    svgEl('path', { d: 'M181 156 L174 136 L163 148 L168 158 Z', fill: hairTip, stroke: ink, 'stroke-width': '2.4', 'stroke-linejoin': 'round' }, svg);

    // Piernas y zapatillas
    svgEl('rect', { x: '98', y: '188', width: '16', height: '24', rx: '7', fill: skin, stroke: ink, 'stroke-width': '3.5' }, svg);
    svgEl('rect', { x: '126', y: '188', width: '16', height: '24', rx: '7', fill: skin, stroke: ink, 'stroke-width': '3.5' }, svg);
    [94, 124].forEach((x) => {
      svgEl('rect', { x: String(x), y: '207', width: '24', height: '14', rx: '6', fill: '#F5F5FF', stroke: ink, 'stroke-width': '3.5' }, svg);
      svgEl('rect', { x: String(x + 2), y: '215', width: '20', height: '5', rx: '2.5', fill: shadow }, svg);
      svgEl('rect', { x: String(x + 6), y: '209', width: '12', height: '4', rx: '2', fill: crystal }, svg);
    });

    // Short / falda
    svgEl('path', { d: 'M90 174 H150 L154 193 H86 Z', fill: shorts, stroke: ink, 'stroke-width': '3.5', 'stroke-linejoin': 'round' }, svg);

    // Chaqueta / hoodie
    svgEl('path', { d: 'M86 134 C80 146, 78 162, 80 180 H160 C162 162, 160 146, 154 134 Z', fill: jacket, stroke: ink, 'stroke-width': '4', 'stroke-linejoin': 'round' }, svg);
    svgEl('rect', { x: '94', y: '136', width: '5', height: '42', rx: '2.5', fill: getPaletteColor('stripe', shadow) }, svg);
    svgEl('rect', { x: '141', y: '136', width: '5', height: '42', rx: '2.5', fill: getPaletteColor('stripe', shadow) }, svg);

    // Brazos
    if (state === 'error') {
      svgEl('path', { d: 'M84 144 C62 134, 60 104, 76 90', stroke: jacket, 'stroke-width': '16', 'stroke-linecap': 'round' }, svg);
      svgEl('path', { d: 'M156 144 C178 134, 180 104, 164 90', stroke: jacket, 'stroke-width': '16', 'stroke-linecap': 'round' }, svg);
      svgEl('circle', { cx: '76', cy: '89', r: '7', fill: skin, stroke: ink, 'stroke-width': '3' }, svg);
      svgEl('circle', { cx: '164', cy: '89', r: '7', fill: skin, stroke: ink, 'stroke-width': '3' }, svg);
    } else if (state === 'greeting' || state === 'needs_you') {
      svgEl('path', { d: 'M84 144 L69 168', stroke: jacket, 'stroke-width': '14', 'stroke-linecap': 'round' }, svg);
      svgEl('circle', { cx: '68', cy: '170', r: '6', fill: skin, stroke: ink, 'stroke-width': '3' }, svg);
      svgEl('path', { d: 'M156 144 C172 132, 182 116, 178 102', stroke: jacket, 'stroke-width': '14', 'stroke-linecap': 'round' }, svg);
      svgEl('circle', { cx: '178', cy: '100', r: '7', fill: skin, stroke: ink, 'stroke-width': '3' }, svg);
    } else {
      svgEl('path', { d: 'M84 144 L71 169', stroke: jacket, 'stroke-width': '14', 'stroke-linecap': 'round' }, svg);
      svgEl('circle', { cx: '70', cy: '171', r: '6', fill: skin, stroke: ink, 'stroke-width': '3' }, svg);
      svgEl('path', { d: 'M156 144 L169 169', stroke: jacket, 'stroke-width': '14', 'stroke-linecap': 'round' }, svg);
      svgEl('circle', { cx: '170', cy: '171', r: '6', fill: skin, stroke: ink, 'stroke-width': '3' }, svg);
    }

    // Cabeza
    svgEl('circle', { cx: '120', cy: '88', r: '47', fill: skin, stroke: ink, 'stroke-width': '4' }, svg);
    svgEl('ellipse', { cx: '92', cy: '105', rx: '7', ry: '4', fill: blush, opacity: '0.62' }, svg);
    svgEl('ellipse', { cx: '148', cy: '105', rx: '7', ry: '4', fill: blush, opacity: '0.62' }, svg);

    // Ojos
    if (state === 'sleep') {
      svgEl('path', { d: 'M90 96 Q99 102 108 96', stroke: ink, 'stroke-width': '3.5', 'stroke-linecap': 'round', fill: 'none' }, svg);
      svgEl('path', { d: 'M132 96 Q141 102 150 96', stroke: ink, 'stroke-width': '3.5', 'stroke-linecap': 'round', fill: 'none' }, svg);
    } else if (state === 'happy' || state === 'celebrate') {
      svgEl('path', { d: 'M89 96 Q99 84 109 96', stroke: ink, 'stroke-width': '3.8', 'stroke-linecap': 'round', fill: 'none' }, svg);
      svgEl('path', { d: 'M131 96 Q141 84 151 96', stroke: ink, 'stroke-width': '3.8', 'stroke-linecap': 'round', fill: 'none' }, svg);
    } else {
      const eyeColor = variant === 'aoi' ? '#7C3AED' : variant === 'sora' ? '#2563EB' : shadow;
      const drawEye = (cx) => {
        svgEl('ellipse', { cx: String(cx), cy: '95', rx: '9', ry: '10.5', fill: ink, stroke: ink, 'stroke-width': '2.5' }, svg);
        svgEl('ellipse', { cx: String(cx), cy: '97', rx: '7.5', ry: '7.5', fill: eyeColor }, svg);
        svgEl('circle', { cx: String(cx - 2.5), cy: '91', r: '3.2', fill: '#FFFFFF' }, svg);
      };
      drawEye(99);
      if (state === 'greeting') {
        svgEl('path', { d: 'M132 95 Q141 88 150 95', stroke: ink, 'stroke-width': '3.6', 'stroke-linecap': 'round', fill: 'none' }, svg);
      } else {
        drawEye(141);
      }
    }

    // Boca
    if (state === 'happy' || state === 'celebrate' || state === 'greeting') {
      svgEl('path', { d: 'M111 111 Q120 124 129 111 Z', fill: '#E8838F', stroke: ink, 'stroke-width': '2.6', 'stroke-linejoin': 'round' }, svg);
    } else {
      svgEl('path', { d: 'M113 111 Q120 118 127 111', stroke: ink, 'stroke-width': '3', 'stroke-linecap': 'round', fill: 'none' }, svg);
    }

    // Flequillo
    svgEl('path', {
      d: 'M70 84 C70 46, 170 46, 170 84 C162 72, 152 68, 146 80 C138 66, 128 66, 122 83 C114 66, 102 66, 94 82 C88 70, 78 72, 70 84 Z',
      fill: hair,
      stroke: ink,
      'stroke-width': '4',
      'stroke-linejoin': 'round'
    }, svg);

    // Auriculares
    const hpColor = variant === 'aoi' ? '#0F172A' : '#F5F5FF';
    svgEl('path', { d: 'M69 92 C66 34, 174 34, 171 92', stroke: hpColor, 'stroke-width': '10', 'stroke-linecap': 'round', fill: 'none' }, svg);
    svgEl('path', { d: 'M69 92 C66 34, 174 34, 171 92', stroke: ink, 'stroke-width': '3.2', 'stroke-linecap': 'round', fill: 'none' }, svg);
    svgEl('ellipse', { cx: '66', cy: '94', rx: '11', ry: '16', fill: hpColor, stroke: ink, 'stroke-width': '3.2' }, svg);
    svgEl('ellipse', { cx: '174', cy: '94', rx: '11', ry: '16', fill: hpColor, stroke: ink, 'stroke-width': '3.2' }, svg);

    // Hebilla característica
    if (variant === 'aoi' || variant === 'rin') {
      svgEl('path', { d: 'M146 60 L158 72 M158 60 L146 72', stroke: crystal, 'stroke-width': '4.5', 'stroke-linecap': 'round' }, svg);
    } else if (variant === 'haru') {
      svgEl('polygon', { points: '154,54 157,62 165,62 159,67 161,75 154,70 147,75 149,67 143,62 151,62', fill: crystal, stroke: ink, 'stroke-width': '2' }, svg);
    } else if (variant === 'sora') {
      svgEl('circle', { cx: '155', cy: '66', r: '6', fill: accent, stroke: ink, 'stroke-width': '2.2' }, svg);
    }

    return svg;
  }

  function createTotoSvg(state) {
    const svg = svgEl('svg', { viewBox: '0 0 240 240', fill: 'none' });
    const orange = '#D6843A';
    const cream = '#F7E9DC';
    const amber = '#D4A14E';
    const pink = '#E6A19B';
    const ink = '#5B3A2E';

    // Cola esponjosa naranja y crema
    svgEl('path', {
      d: 'M158 188 C196 184, 206 146, 184 134 C174 128, 168 140, 174 152 C180 166, 168 176, 152 178 Z',
      fill: orange,
      stroke: ink,
      'stroke-width': '4',
      'stroke-linejoin': 'round'
    }, svg);
    svgEl('path', {
      d: 'M186 135 C178 131, 172 138, 174 146 C181 147, 188 142, 186 135 Z',
      fill: cream
    }, svg);

    // Cuerpo rechoncho sentado
    svgEl('ellipse', { cx: '120', cy: '166', rx: '56', ry: '48', fill: orange, stroke: ink, 'stroke-width': '4' }, svg);
    // Rayas atigradas suaves en el costado
    svgEl('path', { d: 'M72 152 Q84 156 80 166 M168 152 Q156 156 160 166', stroke: ink, 'stroke-width': '3.5', 'stroke-linecap': 'round', opacity: '0.5', fill: 'none' }, svg);
    // Pechera blanca esponjosa
    svgEl('path', {
      d: 'M86 130 C76 148, 82 178, 120 186 C158 178, 164 148, 154 130 Z',
      fill: cream,
      stroke: ink,
      'stroke-width': '3.2',
      'stroke-linejoin': 'round'
    }, svg);

    // Patitas delanteras y traseras blancas
    svgEl('ellipse', { cx: '78', cy: '204', rx: '16', ry: '11', fill: cream, stroke: ink, 'stroke-width': '3.5' }, svg);
    svgEl('ellipse', { cx: '162', cy: '204', rx: '16', ry: '11', fill: cream, stroke: ink, 'stroke-width': '3.5' }, svg);
    if (state === 'greeting' || state === 'needs_you') {
      svgEl('ellipse', { cx: '102', cy: '208', rx: '13', ry: '10', fill: cream, stroke: ink, 'stroke-width': '3.5' }, svg);
      svgEl('ellipse', { cx: '158', cy: '126', rx: '13', ry: '18', transform: 'rotate(24 158 126)', fill: orange, stroke: ink, 'stroke-width': '3.5' }, svg);
      svgEl('circle', { cx: '163', cy: '114', r: '9', fill: cream, stroke: ink, 'stroke-width': '3' }, svg);
    } else if (state === 'celebrate') {
      svgEl('ellipse', { cx: '76', cy: '126', rx: '12', ry: '18', transform: 'rotate(-28 76 126)', fill: orange, stroke: ink, 'stroke-width': '3.5' }, svg);
      svgEl('circle', { cx: '69', cy: '113', r: '9', fill: cream, stroke: ink, 'stroke-width': '3' }, svg);
      svgEl('ellipse', { cx: '164', cy: '126', rx: '12', ry: '18', transform: 'rotate(28 164 126)', fill: orange, stroke: ink, 'stroke-width': '3.5' }, svg);
      svgEl('circle', { cx: '171', cy: '113', r: '9', fill: cream, stroke: ink, 'stroke-width': '3' }, svg);
    } else {
      svgEl('ellipse', { cx: '102', cy: '208', rx: '13', ry: '10', fill: cream, stroke: ink, 'stroke-width': '3.5' }, svg);
      svgEl('ellipse', { cx: '138', cy: '208', rx: '13', ry: '10', fill: cream, stroke: ink, 'stroke-width': '3.5' }, svg);
    }

    // Orejas triangulares con interior rosa
    svgEl('polygon', { points: '68,78 76,34 106,62', fill: orange, stroke: ink, 'stroke-width': '4', 'stroke-linejoin': 'round' }, svg);
    svgEl('polygon', { points: '76,72 80,46 98,62', fill: pink }, svg);
    svgEl('polygon', { points: '172,78 164,34 134,62', fill: orange, stroke: ink, 'stroke-width': '4', 'stroke-linejoin': 'round' }, svg);
    svgEl('polygon', { points: '164,72 160,46 142,62', fill: pink }, svg);

    // Cabeza redonda esponjosa
    svgEl('ellipse', { cx: '120', cy: '96', rx: '56', ry: '46', fill: orange, stroke: ink, 'stroke-width': '4' }, svg);
    // Zona crema del hocico y mejillas
    svgEl('ellipse', { cx: '120', cy: '114', rx: '34', ry: '22', fill: cream }, svg);
    // Marcas atigradas en la frente
    svgEl('path', { d: 'M120 55 V73 M108 58 L112 73 M132 58 L128 73', stroke: ink, 'stroke-width': '4', 'stroke-linecap': 'round' }, svg);

    // Ojos ámbar de gato según estado
    if (state === 'sleep') {
      svgEl('path', { d: 'M88 100 Q98 106 108 100', stroke: ink, 'stroke-width': '3.8', 'stroke-linecap': 'round', fill: 'none' }, svg);
      svgEl('path', { d: 'M132 100 Q142 106 152 100', stroke: ink, 'stroke-width': '3.8', 'stroke-linecap': 'round', fill: 'none' }, svg);
    } else if (state === 'happy' || state === 'celebrate') {
      svgEl('path', { d: 'M88 102 Q98 90 108 102', stroke: ink, 'stroke-width': '4', 'stroke-linecap': 'round', fill: 'none' }, svg);
      svgEl('path', { d: 'M132 102 Q142 90 152 102', stroke: ink, 'stroke-width': '4', 'stroke-linecap': 'round', fill: 'none' }, svg);
    } else {
      const drawCatEye = (cx) => {
        svgEl('ellipse', { cx: String(cx), cy: '98', rx: '10', ry: '9', fill: amber, stroke: ink, 'stroke-width': '3' }, svg);
        svgEl('ellipse', { cx: String(cx), cy: '98', rx: '4.5', ry: '6.5', fill: ink }, svg);
        svgEl('circle', { cx: String(cx - 3), cy: '94', r: '2.5', fill: '#FFFFFF' }, svg);
      };
      drawCatEye(98);
      if (state === 'greeting') {
        svgEl('path', { d: 'M132 98 Q142 90 152 98', stroke: ink, 'stroke-width': '3.8', 'stroke-linecap': 'round', fill: 'none' }, svg);
      } else {
        drawCatEye(142);
      }
      if (state === 'error' || state === 'thinking') {
        svgEl('path', { d: 'M86 86 L108 91 M154 86 L132 91', stroke: ink, 'stroke-width': '3.6', 'stroke-linecap': 'round' }, svg);
      }
    }

    // Naricita rosa y boca de gato
    svgEl('polygon', { points: '114,108 126,108 120,115', fill: pink, stroke: ink, 'stroke-width': '2', 'stroke-linejoin': 'round' }, svg);
    if (state === 'error') {
      svgEl('ellipse', { cx: '120', cy: '123', rx: '7', ry: '6', fill: '#C96868', stroke: ink, 'stroke-width': '2.4' }, svg);
    } else {
      svgEl('path', { d: 'M120 115 V120 M120 120 Q113 127 107 120 M120 120 Q127 127 133 120', stroke: ink, 'stroke-width': '2.8', 'stroke-linecap': 'round', fill: 'none' }, svg);
    }

    // Bigotes
    svgEl('path', { d: 'M78 112 L52 108 M78 118 L50 120 M162 112 L188 108 M162 118 L190 120', stroke: ink, 'stroke-width': '2.2', 'stroke-linecap': 'round', opacity: '0.7' }, svg);

    return svg;
  }

  function createPlaceholderCharacterSvg(state) {
    if (isDevVariant()) {
      return createDevCharacterSvg(state);
    }
    const variant = character && character.placeholderVariant;
    if (variant === 'toto') {
      return createTotoSvg(state);
    }
    if (variant === 'aoi' || variant === 'haru' || variant === 'sora' || variant === 'rin') {
      return createCrewCharacterSvg(state, variant);
    }
    const svg = svgEl('svg', { viewBox: '0 0 240 240', fill: 'none' });
    const hair = '#35455E';
    const crystal = '#3FB8C1';
    const crystalDark = '#267B88';
    const crystalLight = '#B9F3F4';
    const jacket = '#F5EFE1';
    const shorts = '#2F3542';
    const skin = '#FFE8DC';
    const blush = '#F7B7B2';
    const ink = '#252B36';

    // Pelo trasero (corte corto con puntas de cristal)
    svgEl('path', {
      d: 'M66 96 C62 126, 56 144, 62 152 L75 138 L81 156 L92 140 L148 140 L159 156 L165 138 L178 152 C184 144, 178 126, 174 96 Z',
      fill: hair,
      stroke: ink,
      'stroke-width': '4',
      'stroke-linejoin': 'round'
    }, svg);
    // Puntas de cristal turquesa
    svgEl('path', { d: 'M62 152 L69 135 L77 146 L70 156 Z', fill: crystal, stroke: ink, 'stroke-width': '2.5', 'stroke-linejoin': 'round' }, svg);
    svgEl('path', { d: 'M81 156 L86 138 L94 146 L89 156 Z', fill: crystalLight, stroke: ink, 'stroke-width': '2.5', 'stroke-linejoin': 'round' }, svg);
    svgEl('path', { d: 'M159 156 L154 138 L146 146 L151 156 Z', fill: crystalLight, stroke: ink, 'stroke-width': '2.5', 'stroke-linejoin': 'round' }, svg);
    svgEl('path', { d: 'M178 152 L171 135 L163 146 L170 156 Z', fill: crystal, stroke: ink, 'stroke-width': '2.5', 'stroke-linejoin': 'round' }, svg);

    // Piernas
    svgEl('rect', { x: '98', y: '188', width: '16', height: '24', rx: '7', fill: skin, stroke: ink, 'stroke-width': '3.5' }, svg);
    svgEl('rect', { x: '126', y: '188', width: '16', height: '24', rx: '7', fill: skin, stroke: ink, 'stroke-width': '3.5' }, svg);

    // Zapatillas (crema + oscuro + turquesa)
    [94, 124].forEach((x) => {
      svgEl('rect', { x: String(x), y: '207', width: '24', height: '14', rx: '6', fill: jacket, stroke: ink, 'stroke-width': '3.5' }, svg);
      svgEl('rect', { x: String(x + 2), y: '215', width: '20', height: '5', rx: '2.5', fill: crystalDark }, svg);
      svgEl('rect', { x: String(x + 6), y: '209', width: '12', height: '4', rx: '2', fill: crystal }, svg);
    });

    // Short oscuro
    svgEl('path', {
      d: 'M92 174 H148 L151 193 H124 L120 185 L116 193 H89 Z',
      fill: shorts,
      stroke: ink,
      'stroke-width': '3.5',
      'stroke-linejoin': 'round'
    }, svg);

    // Campera oversize crema
    svgEl('path', {
      d: 'M88 134 C82 146, 80 162, 82 180 H158 C160 162, 158 146, 152 134 Z',
      fill: jacket,
      stroke: ink,
      'stroke-width': '4',
      'stroke-linejoin': 'round'
    }, svg);
    // Costuras y cierre turquesa
    svgEl('line', { x1: '120', y1: '136', x2: '120', y2: '179', stroke: crystalDark, 'stroke-width': '3' }, svg);
    svgEl('line', { x1: '93', y1: '143', x2: '90', y2: '177', stroke: crystal, 'stroke-width': '2', 'stroke-dasharray': '4 4' }, svg);
    svgEl('line', { x1: '147', y1: '143', x2: '150', y2: '177', stroke: crystal, 'stroke-width': '2', 'stroke-dasharray': '4 4' }, svg);
    // Dije cristal en el cierre
    svgEl('polygon', { points: '120,136 126,144 120,154 114,144', fill: crystal, stroke: ink, 'stroke-width': '2' }, svg);

    // Brazos según el estado
    if (state === 'error') {
      // Se agarra la cabeza dramáticamente
      svgEl('path', { d: 'M86 144 C64 134, 62 104, 78 90', stroke: jacket, 'stroke-width': '16', 'stroke-linecap': 'round' }, svg);
      svgEl('path', { d: 'M86 144 C64 134, 62 104, 78 90', stroke: ink, 'stroke-width': '4', 'stroke-linecap': 'round', fill: 'none', opacity: '0.85' }, svg);
      svgEl('circle', { cx: '78', cy: '89', r: '7', fill: skin, stroke: ink, 'stroke-width': '3' }, svg);
      svgEl('path', { d: 'M154 144 C176 134, 178 104, 162 90', stroke: jacket, 'stroke-width': '16', 'stroke-linecap': 'round' }, svg);
      svgEl('path', { d: 'M154 144 C176 134, 178 104, 162 90', stroke: ink, 'stroke-width': '4', 'stroke-linecap': 'round', fill: 'none', opacity: '0.85' }, svg);
      svgEl('circle', { cx: '162', cy: '89', r: '7', fill: skin, stroke: ink, 'stroke-width': '3' }, svg);
    } else if (state === 'greeting' || state === 'needs_you') {
      // Mano izquierda abajo, derecha levantada saludando / haciendo señas
      svgEl('path', { d: 'M86 144 L70 168', stroke: jacket, 'stroke-width': '14', 'stroke-linecap': 'round' }, svg);
      svgEl('circle', { cx: '69', cy: '170', r: '6', fill: skin, stroke: ink, 'stroke-width': '3' }, svg);
      svgEl('path', { d: 'M154 144 C170 132, 180 116, 176 102', stroke: jacket, 'stroke-width': '14', 'stroke-linecap': 'round' }, svg);
      svgEl('circle', { cx: '176', cy: '100', r: '7', fill: skin, stroke: ink, 'stroke-width': '3' }, svg);
    } else {
      svgEl('path', { d: 'M86 144 L72 169', stroke: jacket, 'stroke-width': '14', 'stroke-linecap': 'round' }, svg);
      svgEl('circle', { cx: '71', cy: '171', r: '6', fill: skin, stroke: ink, 'stroke-width': '3' }, svg);
      svgEl('path', { d: 'M154 144 L168 169', stroke: jacket, 'stroke-width': '14', 'stroke-linecap': 'round' }, svg);
      svgEl('circle', { cx: '169', cy: '171', r: '6', fill: skin, stroke: ink, 'stroke-width': '3' }, svg);
    }

    // Cabeza (proporción chibi 1:2)
    svgEl('circle', { cx: '120', cy: '88', r: '48', fill: skin, stroke: ink, 'stroke-width': '4' }, svg);

    // Mejillas
    svgEl('ellipse', { cx: '92', cy: '105', rx: '7', ry: '4', fill: blush, opacity: '0.6' }, svg);
    svgEl('ellipse', { cx: '148', cy: '105', rx: '7', ry: '4', fill: blush, opacity: '0.6' }, svg);

    // Ojos facetados turquesa según expresión
    if (state === 'sleep') {
      svgEl('path', { d: 'M90 96 Q99 102 108 96', stroke: ink, 'stroke-width': '3.5', 'stroke-linecap': 'round', fill: 'none' }, svg);
      svgEl('path', { d: 'M132 96 Q141 102 150 96', stroke: ink, 'stroke-width': '3.5', 'stroke-linecap': 'round', fill: 'none' }, svg);
    } else if (state === 'error') {
      svgEl('circle', { cx: '99', cy: '94', r: '10', fill: '#FFFFFF', stroke: ink, 'stroke-width': '3' }, svg);
      svgEl('circle', { cx: '141', cy: '94', r: '10', fill: '#FFFFFF', stroke: ink, 'stroke-width': '3' }, svg);
      svgEl('circle', { cx: '99', cy: '94', r: '3.5', fill: crystalDark }, svg);
      svgEl('circle', { cx: '141', cy: '94', r: '3.5', fill: crystalDark }, svg);
    } else if (state === 'happy' || state === 'celebrate') {
      svgEl('path', { d: 'M89 96 Q99 84 109 96', stroke: ink, 'stroke-width': '3.8', 'stroke-linecap': 'round', fill: 'none' }, svg);
      svgEl('path', { d: 'M131 96 Q141 84 151 96', stroke: ink, 'stroke-width': '3.8', 'stroke-linecap': 'round', fill: 'none' }, svg);
    } else {
      const winkRight = state === 'greeting';
      const drawEye = (cx) => {
        svgEl('ellipse', { cx: String(cx), cy: '95', rx: '9', ry: '10.5', fill: crystalDark, stroke: ink, 'stroke-width': '2.5' }, svg);
        svgEl('ellipse', { cx: String(cx), cy: '97', rx: '7.5', ry: '7.5', fill: crystal }, svg);
        // Brillo facetado
        svgEl('polygon', { points: `${cx - 3},88 ${cx + 2},91 ${cx - 1},95 ${cx - 5},92`, fill: '#FFFFFF' }, svg);
        svgEl('circle', { cx: String(cx + 3.5), cy: '100', r: '2.2', fill: crystalLight }, svg);
      };
      drawEye(99);
      if (winkRight) {
        svgEl('path', { d: 'M132 95 Q141 88 150 95', stroke: ink, 'stroke-width': '3.6', 'stroke-linecap': 'round', fill: 'none' }, svg);
      } else {
        drawEye(141);
      }
    }

    // Boca según estado
    if (state === 'error') {
      svgEl('ellipse', { cx: '120', cy: '115', rx: '9', ry: '7', fill: '#D16D78', stroke: ink, 'stroke-width': '2.6' }, svg);
    } else if (state === 'happy' || state === 'celebrate' || state === 'greeting') {
      svgEl('path', { d: 'M111 111 Q120 124 129 111 Z', fill: '#E8838F', stroke: ink, 'stroke-width': '2.6', 'stroke-linejoin': 'round' }, svg);
    } else if (state === 'thinking' || state === 'searching') {
      svgEl('path', { d: 'M115 113 Q120 111 125 114', stroke: ink, 'stroke-width': '3', 'stroke-linecap': 'round', fill: 'none' }, svg);
    } else if (state === 'sleep') {
      svgEl('circle', { cx: '121', cy: '114', r: '3.2', fill: '#E8838F', stroke: ink, 'stroke-width': '2' }, svg);
    } else if (state === 'needs_you') {
      svgEl('circle', { cx: '120', cy: '113', r: '4.5', fill: '#E8838F', stroke: ink, 'stroke-width': '2.4' }, svg);
    } else {
      svgEl('path', { d: 'M113 111 Q120 118 127 111', stroke: ink, 'stroke-width': '3', 'stroke-linecap': 'round', fill: 'none' }, svg);
    }

    // Flequillo azul noche
    svgEl('path', {
      d: 'M70 84 C70 46, 170 46, 170 84 C162 72, 152 68, 146 80 C138 66, 128 66, 122 83 C114 66, 102 66, 94 82 C88 70, 78 72, 70 84 Z',
      fill: hair,
      stroke: ink,
      'stroke-width': '4',
      'stroke-linejoin': 'round'
    }, svg);

    // Hebilla de fragmento de cristal
    svgEl('polygon', {
      points: '153,61 167,56 164,69 150,72',
      fill: crystal,
      stroke: ink,
      'stroke-width': '2.5',
      'stroke-linejoin': 'round'
    }, svg);
    svgEl('polygon', { points: '154,62 164,59 160,65', fill: crystalLight, opacity: '0.9' }, svg);

    return svg;
  }

  function buildFxProps() {
    clearEl(fxLayer);
    const cMain = getPaletteColor('crystal', '#B86CFF');
    const cDark = getPaletteColor('crystalShadow', '#7F77DD');
    const cLight = getPaletteColor('crystalHighlight', '#E6D9FF');
    const cSoft = getPaletteColor('hairTip', cLight);
    const cStroke = getPaletteColor('ink', '#2A2240');
    const cCel = getPaletteColor('crystal', cMain);

    // Teclado de cristal (coding)
    const coding = document.createElement('div');
    coding.className = 'fx-prop fx-coding';
    const codingSvg = svgEl('svg', { viewBox: '0 0 120 38', fill: 'none' });
    svgEl('rect', { x: '6', y: '8', width: '108', height: '24', rx: '6', fill: cMain, 'fill-opacity': '0.9', stroke: cStroke, 'stroke-width': '2.5' }, codingSvg);
    for (let i = 0; i < 6; i++) {
      svgEl('rect', { x: String(14 + i * 15), y: '14', width: '11', height: '5', rx: '1.5', fill: cLight }, codingSvg);
    }
    svgEl('rect', { x: '26', y: '22', width: '68', height: '5', rx: '1.5', fill: cLight }, codingSvg);
    coding.appendChild(codingSvg);
    fxLayer.appendChild(coding);

    // Página de cristal (reading)
    const reading = document.createElement('div');
    reading.className = 'fx-prop fx-reading';
    const readingSvg = svgEl('svg', { viewBox: '0 0 64 78', fill: 'none' });
    svgEl('path', { d: 'M10 8 H42 L54 20 V70 H10 Z', fill: cLight, stroke: cStroke, 'stroke-width': '2.8', 'stroke-linejoin': 'round' }, readingSvg);
    svgEl('path', { d: 'M42 8 V20 H54', fill: cMain, stroke: cStroke, 'stroke-width': '2.4', 'stroke-linejoin': 'round' }, readingSvg);
    svgEl('line', { x1: '19', y1: '32', x2: '45', y2: '32', stroke: cDark, 'stroke-width': '3', 'stroke-linecap': 'round' }, readingSvg);
    svgEl('line', { x1: '19', y1: '44', x2: '45', y2: '44', stroke: cDark, 'stroke-width': '3', 'stroke-linecap': 'round' }, readingSvg);
    svgEl('line', { x1: '19', y1: '56', x2: '36', y2: '56', stroke: cDark, 'stroke-width': '3', 'stroke-linecap': 'round' }, readingSvg);
    reading.appendChild(readingSvg);
    fxLayer.appendChild(reading);

    // Ventanita de consola (terminal)
    const terminal = document.createElement('div');
    terminal.className = 'fx-prop fx-terminal';
    const termSvg = svgEl('svg', { viewBox: '0 0 80 56', fill: 'none' });
    svgEl('rect', { x: '4', y: '6', width: '72', height: '44', rx: '7', fill: cStroke, stroke: cMain, 'stroke-width': '3' }, termSvg);
    svgEl('path', { d: 'M17 22 L28 30 L17 38', stroke: cSoft, 'stroke-width': '3.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, termSvg);
    svgEl('line', { x1: '34', y1: '38', x2: '52', y2: '38', stroke: cMain, 'stroke-width': '3.5', 'stroke-linecap': 'round' }, termSvg);
    terminal.appendChild(termSvg);
    fxLayer.appendChild(terminal);

    // Lupa (searching)
    const searching = document.createElement('div');
    searching.className = 'fx-prop fx-searching';
    const searchSvg = svgEl('svg', { viewBox: '0 0 64 64', fill: 'none' });
    svgEl('circle', { cx: '26', cy: '26', r: '15', fill: cSoft, 'fill-opacity': '0.68', stroke: cStroke, 'stroke-width': '4' }, searchSvg);
    svgEl('line', { x1: '37', y1: '37', x2: '54', y2: '54', stroke: cDark, 'stroke-width': '7', 'stroke-linecap': 'round' }, searchSvg);
    svgEl('line', { x1: '37', y1: '37', x2: '54', y2: '54', stroke: cStroke, 'stroke-width': '2.2', 'stroke-linecap': 'round' }, searchSvg);
    searching.appendChild(searchSvg);
    fxLayer.appendChild(searching);

    // Signo "!" ámbar (needs_you)
    const needs = document.createElement('div');
    needs.className = 'fx-prop fx-needs';
    const needsSvg = svgEl('svg', { viewBox: '0 0 48 72', fill: 'none' });
    svgEl('polygon', { points: '24,4 35,16 29,46 19,46 13,16', fill: '#F5A641', stroke: cStroke, 'stroke-width': '3', 'stroke-linejoin': 'round' }, needsSvg);
    svgEl('polygon', { points: '24,52 32,60 24,68 16,60', fill: '#F5A641', stroke: cStroke, 'stroke-width': '3', 'stroke-linejoin': 'round' }, needsSvg);
    needs.appendChild(needsSvg);
    fxLayer.appendChild(needs);

    // Cristal completo + destellos (celebrate) usando la paleta del personaje activo
    const celebrate = document.createElement('div');
    celebrate.className = 'fx-prop fx-celebrate';
    const celSvg = svgEl('svg', { viewBox: '0 0 80 80', fill: 'none' });
    svgEl('polygon', { points: '40,8 60,34 40,72 20,34', fill: cCel, stroke: cStroke, 'stroke-width': '3', 'stroke-linejoin': 'round' }, celSvg);
    svgEl('polygon', { points: '40,8 60,34 40,36', fill: '#FFFFFF', opacity: '0.78' }, celSvg);
    svgEl('polygon', { points: '40,36 60,34 40,72', fill: cDark, opacity: '0.55' }, celSvg);
    svgEl('polygon', { points: '40,8 40,36 20,34', fill: cLight, opacity: '0.68' }, celSvg);
    svgEl('path', { d: 'M12 18 L14 24 L20 26 L14 28 L12 34 L10 28 L4 26 L10 24 Z', fill: cLight }, celSvg);
    svgEl('path', { d: 'M68 14 L70 19 L75 21 L70 23 L68 28 L66 23 L61 21 L66 19 Z', fill: cSoft }, celSvg);
    svgEl('path', { d: 'M65 50 L67 54 L71 56 L67 58 L65 62 L63 58 L59 56 L63 54 Z', fill: cLight }, celSvg);
    celebrate.appendChild(celSvg);
    fxLayer.appendChild(celebrate);

    // Destellos happy
    const happy = document.createElement('div');
    happy.className = 'fx-prop fx-happy';
    const happySvg = svgEl('svg', { viewBox: '0 0 200 200', fill: 'none' });
    svgEl('path', { d: 'M32 48 L35 55 L42 58 L35 61 L32 68 L29 61 L22 58 L29 55 Z', fill: cSoft }, happySvg);
    svgEl('path', { d: 'M168 38 L171 45 L178 48 L171 51 L168 58 L165 51 L158 48 L165 45 Z', fill: '#FFE1A3' }, happySvg);
    svgEl('path', { d: 'M158 106 L160 111 L165 113 L160 115 L158 120 L156 115 L151 113 L156 111 Z', fill: cLight }, happySvg);
    happy.appendChild(happySvg);
    fxLayer.appendChild(happy);

    // Zzz (sleep)
    const sleep = document.createElement('div');
    sleep.className = 'fx-prop fx-sleep';
    const sleepSvg = svgEl('svg', { viewBox: '0 0 60 60', fill: 'none' });
    const t1 = svgEl('text', { x: '6', y: '44', fill: '#8FA3B8', 'font-size': '16', 'font-weight': '700' }, sleepSvg);
    t1.textContent = 'z';
    const t2 = svgEl('text', { x: '22', y: '30', fill: '#8FA3B8', 'font-size': '20', 'font-weight': '700' }, sleepSvg);
    t2.textContent = 'Z';
    const t3 = svgEl('text', { x: '40', y: '18', fill: '#8FA3B8', 'font-size': '14', 'font-weight': '700' }, sleepSvg);
    t3.textContent = 'z';
    sleep.appendChild(sleepSvg);
    fxLayer.appendChild(sleep);

    // Git branch (status/diff/branch)
    const makeBadge = (cls) => {
      const div = document.createElement('div');
      div.className = 'fx-prop fx-hint-badge ' + cls;
      const svg = svgEl('svg', { viewBox: '0 0 72 72', fill: 'none' });
      svgEl('rect', { x: '6', y: '6', width: '60', height: '60', rx: '14', fill: cStroke, stroke: cMain, 'stroke-width': '3' }, svg);
      div.appendChild(svg);
      fxLayer.appendChild(div);
      return svg;
    };

    const gitSvg = makeBadge('fx-git');
    svgEl('line', { x1: '26', y1: '22', x2: '26', y2: '50', stroke: cSoft, 'stroke-width': '4', 'stroke-linecap': 'round' }, gitSvg);
    svgEl('path', { d: 'M26 42 C26 32, 46 34, 46 24', stroke: cMain, 'stroke-width': '4', 'stroke-linecap': 'round', fill: 'none' }, gitSvg);
    svgEl('circle', { cx: '26', cy: '22', r: '5.5', fill: cLight, stroke: cStroke, 'stroke-width': '2' }, gitSvg);
    svgEl('circle', { cx: '26', cy: '50', r: '5.5', fill: cLight, stroke: cStroke, 'stroke-width': '2' }, gitSvg);
    svgEl('circle', { cx: '46', cy: '24', r: '5.5', fill: cSoft, stroke: cStroke, 'stroke-width': '2' }, gitSvg);

    const gitCommitSvg = makeBadge('fx-git-commit');
    svgEl('line', { x1: '18', y1: '36', x2: '54', y2: '36', stroke: cSoft, 'stroke-width': '4', 'stroke-linecap': 'round' }, gitCommitSvg);
    svgEl('circle', { cx: '36', cy: '36', r: '12', fill: cMain, stroke: '#FFFFFF', 'stroke-width': '3.5' }, gitCommitSvg);
    svgEl('path', { d: 'M30 36 L34 40 L42 31', stroke: '#FFFFFF', 'stroke-width': '3.2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, gitCommitSvg);

    const gitPushSvg = makeBadge('fx-git-push');
    const pushArrow = svgEl('g', { class: 'fx-arrow-up' }, gitPushSvg);
    svgEl('line', { x1: '36', y1: '50', x2: '36', y2: '22', stroke: cSoft, 'stroke-width': '5', 'stroke-linecap': 'round' }, pushArrow);
    svgEl('path', { d: 'M24 32 L36 20 L48 32', stroke: '#FFFFFF', 'stroke-width': '5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' }, pushArrow);
    svgEl('line', { x1: '22', y1: '52', x2: '50', y2: '52', stroke: cMain, 'stroke-width': '3.5', 'stroke-linecap': 'round' }, gitPushSvg);

    const gitPullSvg = makeBadge('fx-git-pull');
    const pullArrow = svgEl('g', { class: 'fx-arrow-down' }, gitPullSvg);
    svgEl('line', { x1: '36', y1: '20', x2: '36', y2: '46', stroke: cSoft, 'stroke-width': '5', 'stroke-linecap': 'round' }, pullArrow);
    svgEl('path', { d: 'M24 36 L36 48 L48 36', stroke: '#FFFFFF', 'stroke-width': '5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' }, pullArrow);
    svgEl('line', { x1: '22', y1: '53', x2: '50', y2: '53', stroke: cMain, 'stroke-width': '3.5', 'stroke-linecap': 'round' }, gitPullSvg);

    const testSvg = makeBadge('fx-test');
    svgEl('path', { d: 'M30 20 H42 M33 20 V31 L22 50 H50 L39 31 V20', stroke: cSoft, 'stroke-width': '3.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' }, testSvg);
    svgEl('path', { d: 'M27 42 H45 L48 49 H24 Z', fill: '#4ADE80', opacity: '0.88' }, testSvg);

    const buildSvg = makeBadge('fx-build');
    const gear = svgEl('g', { class: 'fx-gear' }, buildSvg);
    svgEl('circle', { cx: '36', cy: '36', r: '10', stroke: cSoft, 'stroke-width': '5', fill: 'none' }, gear);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const x1 = (36 + Math.cos(a) * 12).toFixed(1);
      const y1 = (36 + Math.sin(a) * 12).toFixed(1);
      const x2 = (36 + Math.cos(a) * 18).toFixed(1);
      const y2 = (36 + Math.sin(a) * 18).toFixed(1);
      svgEl('line', { x1, y1, x2, y2, stroke: cLight, 'stroke-width': '4.5', 'stroke-linecap': 'round' }, gear);
    }

    const installSvg = makeBadge('fx-install');
    svgEl('rect', { x: '20', y: '34', width: '32', height: '20', rx: '4', fill: cMain, opacity: '0.85', stroke: '#FFFFFF', 'stroke-width': '2.4' }, installSvg);
    const dl = svgEl('g', { class: 'fx-arrow-down' }, installSvg);
    svgEl('line', { x1: '36', y1: '16', x2: '36', y2: '31', stroke: '#FFFFFF', 'stroke-width': '4', 'stroke-linecap': 'round' }, dl);
    svgEl('path', { d: 'M29 25 L36 32 L43 25', stroke: '#FFFFFF', 'stroke-width': '3.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' }, dl);

    const dockerSvg = makeBadge('fx-docker');
    svgEl('rect', { x: '18', y: '36', width: '16', height: '14', rx: '2.5', fill: cSoft, stroke: cStroke, 'stroke-width': '2' }, dockerSvg);
    svgEl('rect', { x: '37', y: '36', width: '16', height: '14', rx: '2.5', fill: cMain, stroke: cStroke, 'stroke-width': '2' }, dockerSvg);
    svgEl('rect', { x: '27', y: '20', width: '16', height: '14', rx: '2.5', fill: cLight, stroke: cStroke, 'stroke-width': '2' }, dockerSvg);

    // PreCompact: flechas comprimiendo un núcleo
    const compactSvg = makeBadge('fx-compact');
    svgEl('circle', { cx: '36', cy: '36', r: '7', fill: cSoft, stroke: '#FFFFFF', 'stroke-width': '2' }, compactSvg);
    const compArrows = svgEl('g', { class: 'fx-compact-arrows' }, compactSvg);
    svgEl('path', { d: 'M16 18 L27 29 M27 21 V29 H19', stroke: cLight, 'stroke-width': '3.4', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' }, compArrows);
    svgEl('path', { d: 'M56 18 L45 29 M45 21 V29 H53', stroke: cLight, 'stroke-width': '3.4', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' }, compArrows);
    svgEl('path', { d: 'M16 54 L27 43 M27 51 V43 H19', stroke: cLight, 'stroke-width': '3.4', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' }, compArrows);
    svgEl('path', { d: 'M56 54 L45 43 M45 51 V43 H53', stroke: cLight, 'stroke-width': '3.4', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' }, compArrows);

    // PostCompact: memoria despejada con check
    const compactDoneSvg = makeBadge('fx-compact-done');
    svgEl('circle', { cx: '36', cy: '36', r: '16', fill: cMain, opacity: '0.28', stroke: cSoft, 'stroke-width': '3.2' }, compactDoneSvg);
    svgEl('path', { d: 'M27 36 L33 42 L46 29', stroke: '#4ADE80', 'stroke-width': '4.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' }, compactDoneSvg);
    svgEl('path', { d: 'M52 17 L53.5 21 L57.5 22.5 L53.5 24 L52 28 L50.5 24 L46.5 22.5 L50.5 21 Z', fill: '#FDE68A' }, compactDoneSvg);

    // SubagentStart: dos nodos orbitando
    const subStartSvg = makeBadge('fx-subagent-start');
    svgEl('circle', { cx: '36', cy: '36', r: '16', stroke: cMain, 'stroke-width': '2', 'stroke-dasharray': '4 4', fill: 'none', opacity: '0.65' }, subStartSvg);
    svgEl('circle', { cx: '36', cy: '36', r: '5', fill: cLight }, subStartSvg);
    const duo = svgEl('g', { class: 'fx-orbit-duo' }, subStartSvg);
    svgEl('circle', { cx: '20', cy: '36', r: '6', fill: cSoft, stroke: '#FFFFFF', 'stroke-width': '2' }, duo);
    svgEl('circle', { cx: '52', cy: '36', r: '6', fill: cMain, stroke: '#FFFFFF', 'stroke-width': '2' }, duo);

    // SubagentStop: nodos unidos con check
    const subDoneSvg = makeBadge('fx-subagent-done');
    svgEl('circle', { cx: '27', cy: '30', r: '6.5', fill: cSoft, stroke: '#FFFFFF', 'stroke-width': '2' }, subDoneSvg);
    svgEl('circle', { cx: '45', cy: '30', r: '6.5', fill: cMain, stroke: '#FFFFFF', 'stroke-width': '2' }, subDoneSvg);
    svgEl('path', { d: 'M25 46 L33 53 L49 38', stroke: '#4ADE80', 'stroke-width': '4.4', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' }, subDoneSvg);

    // TaskCompleted: checklist con check brillante
    const taskSvg = makeBadge('fx-task-done');
    svgEl('rect', { x: '20', y: '18', width: '32', height: '36', rx: '6', fill: cLight, 'fill-opacity': '0.18', stroke: cSoft, 'stroke-width': '3' }, taskSvg);
    svgEl('line', { x1: '27', y1: '29', x2: '45', y2: '29', stroke: cLight, 'stroke-width': '3', 'stroke-linecap': 'round', opacity: '0.75' }, taskSvg);
    svgEl('path', { d: 'M27 42 L33 48 L46 35', stroke: '#4ADE80', 'stroke-width': '4.4', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' }, taskSvg);

    // Elicitation: signo "?" ámbar distintivo
    const elicSvg = document.createElement('div');
    elicSvg.className = 'fx-prop fx-hint-badge fx-elicitation';
    const eSvg = svgEl('svg', { viewBox: '0 0 72 72', fill: 'none' });
    svgEl('rect', { x: '6', y: '6', width: '60', height: '60', rx: '14', fill: cStroke, stroke: '#F5A641', 'stroke-width': '3.5' }, eSvg);
    const qText = svgEl('text', { x: '36', y: '49', 'text-anchor': 'middle', fill: '#F5A641', 'font-size': '38', 'font-weight': '800' }, eSvg);
    qText.textContent = '?';
    elicSvg.appendChild(eSvg);
    fxLayer.appendChild(elicSvg);

    // Error: marca "×" carmesí clara
    const errDiv = document.createElement('div');
    errDiv.className = 'fx-prop fx-error';
    const errSvg = svgEl('svg', { viewBox: '0 0 48 48', fill: 'none' });
    svgEl('circle', { cx: '24', cy: '24', r: '18', fill: '#E2606B', stroke: cStroke, 'stroke-width': '3' }, errSvg);
    svgEl('path', { d: 'M16 16 L32 32 M32 16 L16 32', stroke: '#FFFFFF', 'stroke-width': '4.5', 'stroke-linecap': 'round' }, errSvg);
    errDiv.appendChild(errSvg);
    fxLayer.appendChild(errDiv);
  }

  function stopSpriteAnimation() {
    if (spriteTimer) {
      clearTimeout(spriteTimer);
      clearInterval(spriteTimer);
      spriteTimer = null;
    }
    activeSpriteKey = null;
  }

  function renderCharacter(state, animationMode) {
    const mode = animationMode === 'static' ? 'static' : 'spritesheet';
    const sheet =
      character && character.renderMode === 'sprites' && character.poseSheets
        ? character.poseSheets[state]
        : null;
    const useSheet = mode === 'spritesheet' && sheet && sheet.url && sheet.frames >= 2;

    if (useSheet) {
      const nextKey = character.id + ':' + state + ':' + sheet.url;
      if (activeSpriteKey === nextKey && charLayer.firstChild && charLayer.firstChild.className === 'sprite-sheet') {
        return;
      }
      stopSpriteAnimation();
      clearEl(charLayer);

      const el = document.createElement('div');
      el.className = 'sprite-sheet';
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', character.name + ' - ' + state);
      el.style.backgroundImage = 'url("' + sheet.url + '")';
      el.style.backgroundSize = (sheet.frames * 100) + '% 100%';
      el.style.backgroundPosition = '0% 0%';
      charLayer.appendChild(el);
      appEl.setAttribute('data-render', 'spritesheet');
      activeSpriteKey = nextKey;

      const setFrame = (idx) => {
        const denom = sheet.frames - 1;
        const pct = denom > 0 ? (idx / denom) * 100 : 0;
        el.style.backgroundPosition = pct + '% 0%';
      };

      if (!reducedMotionQuery.matches) {
        if (sheet.playback === 'blink') {
          const scheduleBlink = () => {
            const delay = 2500 + Math.random() * 2100;
            spriteTimer = setTimeout(() => {
              if (activeSpriteKey !== nextKey) return;
              setFrame(1);
              spriteTimer = setTimeout(() => {
                if (activeSpriteKey !== nextKey) return;
                setFrame(0);
                // Ocasionalmente un doble parpadeo súper natural
                if (Math.random() < 0.25) {
                  spriteTimer = setTimeout(() => {
                    if (activeSpriteKey !== nextKey) return;
                    setFrame(1);
                    spriteTimer = setTimeout(() => {
                      if (activeSpriteKey !== nextKey) return;
                      setFrame(0);
                      scheduleBlink();
                    }, 130);
                  }, 120);
                } else {
                  scheduleBlink();
                }
              }, 145);
            }, delay);
          };
          scheduleBlink();
        } else {
          let frame = 0;
          const intervalMs = Math.max(80, Math.round(1000 / (sheet.fps || 4)));
          spriteTimer = setInterval(() => {
            if (activeSpriteKey !== nextKey) {
              stopSpriteAnimation();
              return;
            }
            frame = (frame + 1) % sheet.frames;
            setFrame(frame);
          }, intervalMs);
        }
      }
      return;
    }

    stopSpriteAnimation();
    clearEl(charLayer);
    if (character && character.renderMode === 'sprites' && character.poseUrls[state]) {
      // Mismo contenedor .sprite-sheet que las poses animadas para idéntica nitidez en Chromium
      const el = document.createElement('div');
      el.className = 'sprite-sheet';
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', character.name + ' - ' + state);
      el.style.backgroundImage = 'url("' + character.poseUrls[state] + '")';
      el.style.backgroundSize = '100% 100%';
      el.style.backgroundPosition = '0% 0%';
      charLayer.appendChild(el);
      appEl.setAttribute('data-render', 'sprites');
      return;
    }
    appEl.setAttribute('data-render', 'placeholder');
    charLayer.appendChild(createPlaceholderCharacterSvg(state));
  }

  function renderShards(state) {
    clearEl(shardLayer);
    const variant =
      state === 'error'
        ? 'error'
        : state === 'happy' || state === 'celebrate'
          ? 'happy'
          : state === 'needs_you'
            ? 'alert'
            : 'default';

    for (let i = 0; i < 3; i++) {
      const wrapper = document.createElement('div');
      wrapper.className = 'shard shard-' + i;
      if (character && character.renderMode === 'sprites') {
        const variantUrl =
          variant !== 'default' && character.shardVariantUrls
            ? character.shardVariantUrls[variant]
            : null;
        const src = variantUrl || character.shardUrls[i] || character.shardUrls[0];
        if (src) {
          const img = document.createElement('img');
          img.src = src;
          img.alt = '';
          wrapper.appendChild(img);
          shardLayer.appendChild(wrapper);
          continue;
        }
      }
      wrapper.appendChild(createShardSvg(variant));
      shardLayer.appendChild(wrapper);
    }
  }

  function showBubble(text, showSpeechBubbles) {
    if (bubbleTimer) {
      clearTimeout(bubbleTimer);
      bubbleTimer = null;
    }
    if (!showSpeechBubbles || !text) {
      bubbleEl.hidden = true;
      return;
    }
    speechTextEl.textContent = text;
    bubbleEl.hidden = false;
    bubbleTimer = setTimeout(() => {
      bubbleEl.hidden = true;
      bubbleTimer = null;
    }, 5200);
  }

  function stopVerbRotation() {
    if (verbTimer) {
      clearInterval(verbTimer);
      verbTimer = null;
    }
    lastVerbState = null;
    if (verbLineEl) {
      verbLineEl.hidden = true;
    }
  }

  function pickNextVerb(pool) {
    if (!Array.isArray(pool) || pool.length === 0) {
      return '';
    }
    if (pool.length === 1) {
      lastVerbIndex = 0;
      return pool[0];
    }
    let idx = Math.floor(Math.random() * pool.length);
    if (idx === lastVerbIndex) {
      idx = (idx + 1) % pool.length;
    }
    lastVerbIndex = idx;
    return pool[idx];
  }

  function syncVerbRotation(state, showThinkingVerbs, thinkingVerbs) {
    const enabled = showThinkingVerbs !== false;
    const pool = Array.isArray(thinkingVerbs) ? thinkingVerbs : [];
    if (!enabled || !ACTIVE_VERB_STATES.has(state) || pool.length === 0) {
      stopVerbRotation();
      return;
    }
    activeVerbPool = pool;
    const setVerb = () => {
      if (!verbLineEl) return;
      const text = pickNextVerb(activeVerbPool);
      if (!text) return;
      verbLineEl.classList.remove('is-swapping');
      void verbLineEl.offsetWidth;
      verbLineEl.textContent = text;
      verbLineEl.hidden = false;
      verbLineEl.classList.add('is-swapping');
    };
    if (lastVerbState !== state || !verbTimer) {
      lastVerbState = state;
      setVerb();
      if (verbTimer) {
        clearInterval(verbTimer);
      }
      verbTimer = setInterval(setVerb, 3800);
    }
  }

  function applyScale(scale) {
    const numeric = typeof scale === 'number' && Number.isFinite(scale) ? scale : 1;
    const clamped = Math.max(0.5, Math.min(1.8, numeric));
    document.documentElement.style.setProperty('--k-scale', String(clamped));
  }

  function applySnapshot(snapshot, showSpeechBubbles, showShards, showThinkingVerbs, showPort, animationMode, petScale, thinkingVerbs, uiStrings, busRole, serverPort) {
    applyScale(petScale);
    const state = snapshot.state || 'idle';
    const shardsEnabled = showShards !== false;
    const ui = uiStrings || {
      stageAriaLabel: 'Kakera, haz clic para saludar',
      sessionSingular: '1 sesión',
      sessionPlural: '{count} sesiones',
      synced: 'sincronizada',
      placeholder: 'placeholder'
    };

    appEl.setAttribute('data-state', state);
    appEl.setAttribute('data-shards', shardsEnabled ? 'on' : 'off');
    if (snapshot.activeHint) {
      appEl.setAttribute('data-hint', snapshot.activeHint);
    } else {
      appEl.removeAttribute('data-hint');
    }
    const charName = (character && character.name) || 'Kakera';
    stageEl.setAttribute('aria-label', String(ui.stageAriaLabel).replace(/Kakera/g, charName));
    renderCharacter(state, animationMode);
    if (shardsEnabled) {
      renderShards(state);
    } else {
      clearEl(shardLayer);
    }

    stateLabelEl.textContent = snapshot.label || state;
    syncVerbRotation(state, showThinkingVerbs, thinkingVerbs);

    const parts = [];
    if (snapshot.activeHint) {
      parts.push(String(snapshot.activeHint).replace(/_/g, ' '));
    } else if (snapshot.activeToolName) {
      parts.push(snapshot.activeToolName);
    }
    if (snapshot.sessionCount > 0) {
      parts.push(
        snapshot.sessionCount === 1
          ? ui.sessionSingular
          : String(ui.sessionPlural).replace('{count}', String(snapshot.sessionCount))
      );
    }
    if (character && character.renderMode === 'placeholder') {
      parts.push(ui.placeholder);
    }
    if (busRole === 'follower') {
      parts.push(ui.synced);
    } else if (busRole === 'hub' && showPort === true) {
      parts.push(':' + serverPort);
    }
    metaLineEl.textContent = parts.join(' · ');

    if (snapshot.clickNonce > lastClickNonce) {
      lastClickNonce = snapshot.clickNonce;
      stageEl.classList.remove('is-clicked');
      void stageEl.offsetWidth;
      stageEl.classList.add('is-clicked');
    }

    showBubble(snapshot.phrase, showSpeechBubbles);
  }

  stageEl.addEventListener('click', () => {
    vscode.postMessage({ type: 'click' });
  });

  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg || typeof msg !== 'object') {
      return;
    }
    if (msg.type === 'init') {
      character = msg.character;
      if (character && character.id) {
        appEl.setAttribute('data-character', character.id);
      }
      stopSpriteAnimation();
      applyPaletteVars();
      buildFxProps();
      applySnapshot(msg.snapshot, msg.showSpeechBubbles, msg.showShards, msg.showThinkingVerbs, msg.showPort, msg.animationMode, msg.petScale, msg.thinkingVerbs, msg.uiStrings, msg.busRole, msg.serverPort);
    } else if (msg.type === 'state') {
      applySnapshot(msg.snapshot, msg.showSpeechBubbles, msg.showShards, msg.showThinkingVerbs, msg.showPort, msg.animationMode, msg.petScale, msg.thinkingVerbs, msg.uiStrings, msg.busRole, msg.serverPort);
    }
  });

  vscode.postMessage({ type: 'ready' });
})();
