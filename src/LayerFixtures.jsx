// Isolated development route. No library load, autosave or cloud session.
import React, { useState } from 'react'
import { trails } from './seed'
import { project } from './model'

const cases = {
  demo: 'Demo data',
  worst: 'Worst case',
  empty: 'Empty',
  one: 'One',
  large: '1,000 rows',
  limit: '20,000 rows',
}
export const longName = 'bartholomew.fitzgerald@northwind-industries-holdings.example.com'
function fixture(key) {
  if (key === 'demo') return trails()
  const names = [
    longName,
    '   ',
    'Đặng Thị Ngọc Hân',
    'J',
    'نور الهدى عبد الرحمن',
    '👩🏽‍💻 Priya',
    '保存されたコレクション',
    'Q3 Board Deck — FINAL (revised) v12 [approved by legal].pdf',
    'Main navigation\nCollapsed',
    'Title',
    'Title',
  ]
  const mixed = names.map((text, i) => ({
    id: 't' + i,
    type: 'text',
    x: 32,
    y: 40 * i,
    w: 300,
    h: 28,
    text,
    fontSize: 16,
    locked: i === 2,
    hidden: i === 4,
  }))
  mixed.splice(3, 0, { id: 'shape', type: 'ellipse', x: 8, y: 10, w: 32, h: 32, fill: '#7744ff' })
  const many = key === 'limit' ? 20000 : 1000
  const items =
    key === 'empty'
      ? []
      : key === 'one'
        ? mixed.slice(2, 3)
        : key === 'worst'
          ? mixed
          : Array.from({ length: many }, (_, i) => ({
              id: 'tile' + i,
              type: 'rect',
              name: 'Cell ' + (i + 1),
              x: (i % 100) * 16,
              y: Math.floor(i / 100) * 16,
              w: 14,
              h: 14,
              fill: '#a29cea',
            }))
  return project(
    key === 'worst' ? 'International checkout and account recovery — final review' : 'Layer samples',
    items.reverse(),
  )
}

export function LayerFixtures({ Editor }) {
  const param = new URLSearchParams(location.search).get('layers-test')
  const [key, setKey] = useState(Object.hasOwn(cases, param) ? param : 'demo')
  const [doc, save] = useState(() => fixture(key))
  function change(k) {
    history.replaceState(null, '', '?layers-test=' + k)
    setKey(k)
    save(fixture(k))
  }
  return (
    <>
      <style>
        {
          '.studio{height:calc(100dvh - 54px)} .fixture{position:fixed;inset:auto 0 3px;margin:auto;display:flex;flex-wrap:wrap;justify-content:center;width:fit-content;max-width:100%;background:#eee;padding:2px;border-radius:8px}.fixture button{padding:3px 5px;font-size:12px;min-height:24px}.fixture button[aria-pressed=true]{background:white;border-radius:6px}'
        }
      </style>
      <Editor
        key={key}
        project={doc}
        save={save}
        back={() => location.assign('/')}
        notify={() => {}}
        initialPanel="layers"
      />
      <div className="fixture" role="group" aria-label="Layer fixtures">
        {Object.entries(cases).map(([id, label]) => (
          <button key={id} aria-pressed={key === id} onClick={() => change(id)}>
            {label}
          </button>
        ))}
      </div>
    </>
  )
}
