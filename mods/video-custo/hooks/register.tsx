import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Custo, Leitura } from '../types'

const agora = atom({ plugin: 'video-custo', key: 'agora' } as const, null)
const inicio = atom({ plugin: 'video-custo', key: 'inicio' } as const, null)
const historico = atom({ plugin: 'video-custo', key: 'historico' } as const, [])
const oculto = atom({ plugin: 'video-custo', key: 'oculto' } as const, false)

// Antes do primeiro vídeo medido: chute conservador para um vídeo de ~10 produtos.
export const PADRAO: Custo = { h5: 12, d7: 2, ctx: 35, usd: 0 }
// O contexto é compactado perto daqui; acima disso, melhor começar sessão nova.
const CTX_LIMITE = 80
const COLETA = /lista\.mercadolivre\.com\.br/
const RENDER = /hyperframes\s+render/

export function estimativa(lista: readonly Custo[]): { custo: Custo; medido: boolean } {
  if (lista.length === 0) return { custo: PADRAO, medido: false }
  const media = (k: keyof Custo) => lista.reduce((s, c) => s + c[k], 0) / lista.length
  return { custo: { h5: media('h5'), d7: media('d7'), ctx: media('ctx'), usd: media('usd') }, medido: true }
}

/** Quantos vídeos cabem no que sobra de uma janela; null sem leitura. */
export function cabem(usado: number | null, porVideo: number, teto = 100): number | null {
  if (usado === null) return null
  if (porVideo <= 0) return 99
  return Math.max(0, Math.floor((teto - usado) / porVideo))
}

export function barra(pct: number | null, largura = 10): string {
  if (pct === null) return '░'.repeat(largura)
  const cheio = Math.round((Math.min(100, Math.max(0, pct)) / 100) * largura)
  return '█'.repeat(cheio) + '░'.repeat(largura - cheio)
}

export function diferenca(a: Leitura, b: Leitura): Custo {
  // Janela que virou no meio do vídeo dá diferença negativa: conta 0.
  const d = (x: number | null, y: number | null) => (x === null || y === null ? 0 : Math.max(0, y - x))
  return { h5: d(a.h5, b.h5), d7: d(a.d7, b.d7), ctx: d(a.ctx, b.ctx), usd: Math.max(0, b.usd - a.usd) }
}

type Medida = {
  context: { percent?: number }
  rateLimits: readonly { kind: string; percentUsed: number }[]
  cost?: { usd: number }
}

function ler(u: Medida): Leitura {
  const janela = (k: string) => u.rateLimits.find(r => r.kind === k)?.percentUsed ?? null
  return { h5: janela('five_hour'), d7: janela('seven_day'), ctx: u.context.percent ?? null, usd: u.cost?.usd ?? 0 }
}

const cor = (pct: number | null) =>
  pct === null ? 'gray' : pct >= 85 ? 'red' : pct >= 60 ? 'yellow' : 'green'

const pctTxt = (n: number | null) => (n === null ? '--' : `${Math.round(n)}%`)

async function abrir($: EngineInterface) {
  const l = ler(await $.session.usage())
  await update($, agora, () => l)
  await update($, inicio, () => l)
  await $.store.set('inicio', l)
}

async function fechar($: EngineInterface): Promise<Custo | null> {
  const a = await read($, inicio)
  if (!a) return null
  const b = ler(await $.session.usage())
  const custo = diferenca(a, b)
  const nova = [...(await read($, historico)), custo].slice(-10)
  await update($, historico, () => nova)
  await update($, inicio, () => null)
  await update($, agora, () => b)
  await $.store.set('historico', nova)
  await $.store.delete('inicio')
  return custo
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'video-custo', description: 'Mostra/esconde a faixa de custo dos vídeos' })
    await $.command.register({ name: 'video-novo', description: 'Marca o início de um vídeo para medir o custo' })
    await $.command.register({ name: 'video-cancelar', description: 'Descarta a medição aberta sem salvar' })
    await $.command.register({ name: 'video-fim', description: 'Fecha a medição do vídeo atual sem esperar o render' })
    const salvo = (await $.store.get('historico')) as Custo[] | undefined
    if (salvo) await update($, historico, () => salvo)
    const aberto = (await $.store.get('inicio')) as Leitura | undefined
    if (aberto) await update($, inicio, () => aberto)
    const u = ler(await $.session.usage())
    await update($, agora, () => u)
    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    await update($, agora, () => ler(e))
    return next(e)
  })

  // O trabalho de um vídeo começa na busca do Mercado Livre; abre a medição ali se nada estiver aberto.
  on('tool.call', async ($, e, next) => {
    if (e.tool.includes('Claude_Browser') && COLETA.test(JSON.stringify(e)) && !(await read($, inicio))) await abrir($)
    return next(e)
  })

  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const ran = await next(e)
    if (RENDER.test(e.command) && ran.deny === undefined && ran.isError !== true) {
      const c = await fechar($)
      if (c) $.ui.toast(`Vídeo pronto: gastou ~${c.h5.toFixed(1)}% das 5h e ${c.d7.toFixed(1)}% da semana`)
    }
    return ran
  })

  on('command.run', { command: 'video-custo' }, async $ => {
    await update($, oculto, v => !v)
    return { text: (await read($, oculto)) ? 'Faixa de custo escondida.' : 'Faixa de custo visível.' }
  })

  on('command.run', { command: 'video-novo' }, async $ => {
    await abrir($)
    return { text: 'Medição de vídeo iniciada.' }
  })

  on('command.run', { command: 'video-cancelar' }, async $ => {
    await update($, inicio, () => null)
    await $.store.delete('inicio')
    return { text: 'Medição em aberto descartada.' }
  })

  on('command.run', { command: 'video-fim' }, async $ => {
    const c = await fechar($)
    return { text: c ? `Vídeo fechado: ${c.h5.toFixed(1)}% das 5h, ${c.d7.toFixed(1)}% da semana.` : 'Nenhum vídeo em medição.' }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || (await read($, oculto))) return next(e)
    const l = (await read($, agora)) ?? ler(await $.session.usage())
    const { Box, Text } = $.ui.resolve(e)
    const lista = await read($, historico)
    const { custo, medido } = estimativa(lista)
    const a = await read($, inicio)
    const andamento = a ? diferenca(a, l) : null

    const n5 = cabem(l.h5, custo.h5)
    const n7 = cabem(l.d7, custo.d7)
    const nCtx = cabem(l.ctx, custo.ctx, CTX_LIMITE)
    const item = (rotulo: string, pct: number | null) => (
      <Text>
        <Text dimColor>{rotulo} </Text>
        <Text color={cor(pct)}>{barra(pct)}</Text>
        <Text> {pctTxt(pct)}  </Text>
      </Text>
    )

    return (
      <Box flexDirection="column">
        <Text>
          <Text bold>Vídeos </Text>
          {item('5h', l.h5)}
          {item('semana', l.d7)}
          {item('sessão', l.ctx)}
        </Text>
        <Text>
          <Text dimColor>
            1 vídeo ≈ {custo.h5.toFixed(0)}% das 5h · {custo.d7.toFixed(1)}% da semana · {custo.ctx.toFixed(0)}% da sessão
            {medido ? ` (média de ${lista.length} ${lista.length === 1 ? 'vídeo' : 'vídeos'})` : ' (estimativa)'} →{' '}
          </Text>
          <Text bold color={n5 === 0 ? 'red' : 'green'}>
            cabem {n5 ?? '?'} agora
          </Text>
          <Text dimColor>, {n7 ?? '?'} na semana, </Text>
          <Text color={nCtx === 0 ? 'yellow' : undefined}>
            {nCtx === 0 ? 'abra sessão nova (/clear) antes do próximo' : `${nCtx} nesta sessão`}
          </Text>
        </Text>
        {andamento && (
          <Text color="cyan">
            Vídeo em andamento: +{andamento.h5.toFixed(1)}% das 5h, +{andamento.ctx.toFixed(0)}% da sessão até agora
          </Text>
        )}
      </Box>
    )
  })
}
