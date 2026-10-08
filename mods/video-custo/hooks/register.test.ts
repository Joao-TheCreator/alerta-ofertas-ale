import { expect, test } from 'claude-code/testing'

import { barra, cabem, diferenca, estimativa, PADRAO } from './register'

test('sem histórico usa a estimativa padrão', async () => {
  expect(estimativa([])).toEqual({ custo: PADRAO, medido: false })
})

test('média dos vídeos medidos', async () => {
  const { custo, medido } = estimativa([
    { h5: 10, d7: 2, ctx: 30, usd: 1 },
    { h5: 20, d7: 4, ctx: 50, usd: 3 },
  ])
  expect(medido).toBe(true)
  expect(custo).toEqual({ h5: 15, d7: 3, ctx: 40, usd: 2 })
})

test('quantos vídeos cabem', async () => {
  expect(cabem(40, 12)).toBe(5)
  expect(cabem(95, 12)).toBe(0)
  expect(cabem(null, 12)).toBe(null)
  expect(cabem(20, 35, 80)).toBe(1)
})

test('janela que virou no meio do vídeo não dá custo negativo', async () => {
  const c = diferenca({ h5: 90, d7: 10, ctx: 20, usd: 1 }, { h5: 5, d7: 12, ctx: 50, usd: 2 })
  expect(c).toEqual({ h5: 0, d7: 2, ctx: 30, usd: 1 })
})

test('barra de 10 blocos', async () => {
  expect(barra(50)).toBe('█████░░░░░')
  expect(barra(null)).toBe('░░░░░░░░░░')
  expect(barra(130)).toBe('██████████')
})
