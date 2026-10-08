/** Leitura do uso: % da janela de 5h, % da semana, % do contexto, US$ da sessão. */
export type Leitura = { h5: number | null; d7: number | null; ctx: number | null; usd: number }

/** Quanto um vídeo consumiu, em pontos percentuais (e US$). */
export type Custo = { h5: number; d7: number; ctx: number; usd: number }

declare module 'claude-code' {
  interface PluginState {
    'video-custo': {
      agora: Leitura | null
      inicio: Leitura | null
      historico: Custo[]
      oculto: boolean
    }
  }
}
