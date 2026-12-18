'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { compare } = require('../validation-lab.js')
const { courses, paths, grade, restore, record, merge, next } = require('../learn.js')

const answers = {
  foundations: [10, 54, 1],
  aerospace: [12, 240, 2],
  cad: [5, 1.35, 0],
  electrical: [25.2, 0.6, 1],
  chemistry: [250, 20.9, 2],
  validation: [2, 5, 0],
}
test('Academy has reachable, unambiguous exercises with explanations', () => {
  assert.equal(paths.size, 18)
  for (const { id, lessons } of courses) {
    assert.equal(lessons.length, 3)
    const [lab, calculation, decision] = lessons
    const valid = []
    const count = Math.round((lab.max - lab.min) / lab.step)
    for (let i = 0; i <= count; i++) {
      const n = lab.min + i * lab.step
      assert.ok(Number.isFinite(lab.model(n)))
      if (grade(lab, n).passed) valid.push(+n.toFixed(3))
    }
    assert.deepEqual(valid, [answers[id][0]], id)
    assert.equal(grade(lab, lab.start).passed, false)
    assert.equal(grade(calculation, 0).passed, false)
    assert.equal(decision.options.filter((_, i) => grade(decision, i).passed).length, 1)
    lessons.forEach((lesson, i) => {
      const result = grade(lesson, answers[id][i])
      assert.equal(result.passed, true, lesson.title)
      assert.ok(result.message.includes(lesson.why))
      assert.ok(lesson.hint.length > 10)
      for (const v of [null, undefined, '', NaN, Infinity])
        assert.equal(grade(lesson, v).passed, undefined)
    })
  }
})

test('Studio models agree with closed-form values at off-target points', () => {
  const model = (id) => paths.get(id + '/1').lesson.model
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' differs from ' + b)
  close(model('aerospace')(11), (11 * 11) / ((11 * (2 + 1)) / 2))
  close(model('cad')(8.4), ((60 * 40 - 20 * 10) * 8.4 * 2.7) / 1000)
  close(model('electrical')(13.4), (10 + 8 + 13.4) / (24 * 0.9))
  close(model('chemistry')(500), (20 + 60 * 2) / 3)
  close(model('validation')(0), Math.sqrt((1 + 4 + 9) / 3))
  const t = [0, 1, 2]
  for (const offset of [-1, 0, 2, 5]) {
    const simulation = { t, v: [97, 108, 119].map((x) => x + offset) }
    const measured = { t, v: [100, 110, 120] }
    close(model('validation')(offset), compare(simulation, measured).summary.rmse)
  }
})

test('Learning progress resumes, wraps around skipped courses and counts only first attempts', () => {
  const state = restore(null)
  const path = 'cad/1',
    lab = paths.get(path).lesson
  state.last = path
  for (const v of [NaN, lab.max + 1, lab.min + lab.step / 2]) record(state, path, grade(lab, v))
  assert.deepEqual(state.misses, {})
  for (const v of [2, 3, 5, 5, 3]) record(state, path, grade(lab, v))
  assert.equal(state.misses[path], 2)
  assert.equal(state.solved[path], true)
  assert.deepEqual(restore(JSON.stringify(state)), state)
  assert.equal(next(state, path), 'cad/2')
  assert.equal(next(state, 'validation/3'), 'foundations/1')
  for (const key of paths.keys()) record(state, key, { passed: true })
  assert.equal(next(state, path), 'complete')
})

test('Progress accepts known keys only and merges by union and maximum retries', () => {
  const blank = restore(null)
  for (const value of [
    '{',
    '[]',
    'true',
    '{"last":"__proto__","solved":{"x":true,"cad/1":"yes"},"misses":{"cad/1":-1}}',
  ]) {
    assert.deepEqual(restore(value), blank)
  }
  const state = restore('{"last":"cad/1","solved":{"cad/1":true},"misses":{"cad/1":1,"cad/2":4}}')
  const other = restore('{"last":"cad/2","solved":{"cad/2":true},"misses":{"cad/1":5,"cad/2":2}}')
  merge(state, other)
  merge(state, other)
  assert.deepEqual(state, {
    last: 'cad/1',
    solved: { 'cad/1': true, 'cad/2': true },
    misses: { 'cad/1': 5, 'cad/2': 4 },
  })
})
