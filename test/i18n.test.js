'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { listAvailableLocales, loadLocale, resolveCharacterLocale } = require('../dist/core/i18n');
const { PetStateMachine } = require('../dist/core/stateMachine');
const { ALL_PET_STATES } = require('../dist/core/types');

test('listAvailableLocales finds es and en packs', () => {
  const locales = listAvailableLocales(process.cwd());
  const codes = locales.map((l) => l.code);
  assert.ok(codes.includes('es'));
  assert.ok(codes.includes('en'));
});

test('es locale uses neutral Latin American Spanish with all 12 states', () => {
  const es = loadLocale(process.cwd(), 'es');
  assert.equal(es.code, 'es');
  for (const state of ALL_PET_STATES) {
    assert.ok(es.labels[state] && es.labels[state].length > 0, `Missing label for ${state}`);
    assert.ok(Array.isArray(es.phrases[state]) && es.phrases[state].length > 0, `Missing phrases for ${state}`);
  }
  const allText = JSON.stringify(es).toLowerCase();
  assert.equal(/\b(che|boludo|joyita|despeinás|avisame|bancame|mirá|frené|podés|necesitás|elegí|iniciá|pepas?|alfajor(es)?|asado|mate|solcito)\b/.test(allText), false);
});

test('en locale loads cleanly and updates PetStateMachine live', () => {
  const en = loadLocale(process.cwd(), 'en');
  assert.equal(en.code, 'en');
  assert.equal(en.labels.idle, 'Idle');

  const sm = new PetStateMachine({
    locale: loadLocale(process.cwd(), 'es'),
    scheduleTimer: () => null,
    cancelTimer: () => {}
  });
  assert.equal(sm.getSnapshot().label, 'En espera');

  sm.setLocale(en);
  assert.equal(sm.getSnapshot().label, 'Idle');
  assert.ok(en.phrases.idle.includes(sm.getSnapshot().phrase));
});

test('unknown locale falls back cleanly to es', () => {
  const fallback = loadLocale(process.cwd(), 'xx-unknown');
  assert.equal(fallback.code, 'es');
});

test('all 9 characters have custom voices in both es and en with neutral Spanish', () => {
  const es = loadLocale(process.cwd(), 'es');
  const en = loadLocale(process.cwd(), 'en');
  const ids = ['kakera', 'aoi', 'haru', 'sora', 'rin', 'toto', 'lune', 'kira', 'hashi'];

  for (const id of ids) {
    const esChar = resolveCharacterLocale(es, id);
    const enChar = resolveCharacterLocale(en, id);
    assert.ok(esChar.phrases.idle !== es.phrases.idle, `Missing es override for ${id}`);
    assert.ok(enChar.phrases.idle !== en.phrases.idle, `Missing en override for ${id}`);
    assert.ok(esChar.click !== es.click, `Missing es click override for ${id}`);
    assert.ok(enChar.click !== en.click, `Missing en click override for ${id}`);
  }

  // Fallback para personaje sin override
  const unknown = resolveCharacterLocale(es, 'custom-new');
  assert.deepEqual(unknown.phrases.idle, es.phrases.idle);

  // Género en etiquetas por personaje y sin referencias al mate en Toto
  const totoEs = resolveCharacterLocale(es, 'toto');
  assert.equal(totoEs.labels.happy, 'Contento');
  assert.equal(resolveCharacterLocale(es, 'hashi').labels.happy, 'Contento');
  assert.equal(resolveCharacterLocale(es, 'lune').labels.happy, 'Contenta');
  assert.equal(resolveCharacterLocale(es, 'kira').labels.happy, 'Contenta');
  assert.equal(resolveCharacterLocale(es, 'kakera').labels.happy, 'Contenta');
  assert.equal(/\bmate\b/i.test(JSON.stringify(es.characters.toto)), false);
  assert.equal(/\bmate\b/i.test(JSON.stringify(en.characters.toto)), false);

  // Verbos rotativos originales de pensamiento (estilo spinner verbs)
  assert.ok(es.thinkingVerbs.length >= 40, `Expected >=40 es thinkingVerbs, got ${es.thinkingVerbs.length}`);
  assert.ok(en.thinkingVerbs.length >= 40, `Expected >=40 en thinkingVerbs, got ${en.thinkingVerbs.length}`);
});
