// Run with: node --test tests/gamepadnavigation.test.ts (Node 22.18 or newer)
import { test } from 'node:test'
import assert from 'node:assert/strict'
// @ts-ignore Node needs the file extension
import { findNext } from '../renderer/lib/gamepadnavigation.ts'

const box = (left:number, top:number, width = 100, height = 40) => ({ left, top, right: left + width, bottom: top + height })

// header:  0 1 2
// cards:   3 4
const rects = [box(0, 0), box(150, 0), box(300, 0), box(0, 300), box(250, 300)]

test('moves along a row', () => {
    assert.equal(findNext(rects[0], rects, 'right'), 1)
    assert.equal(findNext(rects[2], rects, 'left'), 1)
    assert.equal(findNext(rects[3], rects, 'right'), 4)
})
test('moves between rows to the closest column', () => {
    assert.equal(findNext(rects[0], rects, 'down'), 3)
    assert.equal(findNext(rects[2], rects, 'down'), 4)
    assert.equal(findNext(rects[4], rects, 'up'), 2)
})
test('stops at the edges', () => {
    assert.equal(findNext(rects[0], rects, 'left'), -1)
    assert.equal(findNext(rects[0], rects, 'up'), -1)
    assert.equal(findNext(rects[4], rects, 'right'), -1)
    assert.equal(findNext(rects[3], rects, 'down'), -1)
})
