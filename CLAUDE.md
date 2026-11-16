# Alerta de Ofertas com Alê — produção de vídeos

> **Branch `joao/canal-afiliados`:** também contém o canal **TOP5 BR** do João (rankings "Top 5" narrados), em `canal-afiliados/`, com regras próprias em `canal-afiliados/CLAUDE.md`. Para trabalhar nele, abra o Claude Code dentro de `canal-afiliados/`. O resto deste arquivo vale só para o canal da Alê.

Vídeos de YouTube no formato "achadinhos": produtos estáticos passando, com fotos, medidas, preço de/por, Pix, parcelas e "Link nº X abaixo do vídeo". Canal **Alerta de Ofertas com Alê** (mãe do João). A monetização é por marcação de produtos no **YouTube Shopping** (cartões abaixo do vídeo), não por link na descrição.

## Como fazer um vídeo

Use a skill `video-ofertas` (`.claude/skills/video-ofertas/SKILL.md`). Resumo:

1. Coleta no Mercado Livre pelo **navegador embutido logado**, com `coleta_ml.js` (uma linha por anúncio; nunca `get_page_text` em anúncio — gasta muito). API pública e curl são bloqueados.
2. `produtos.json` em `C:\hfp\<nome>` (caminho curto: OneDrive dá `ENAMETOOLONG` no render).
3. `python .claude/skills/video-ofertas/montar.py C:\hfp\<nome>` → `index.html` + `descricao.txt`.
4. `npx hyperframes lint` → `snapshot` → `render` em segundo plano. Render não gasta tokens.

## Padrão do canal (decidido em 2026-10-07)

| Item | Valor |
|---|---|
| Duração | ~13 min |
| Introdução | 40 s (título, mosaico das fotos, frases) |
| Por produto | 30 s, até 6 fotos |
| Nº de produtos | ~25 |
| Resolução | **720p** a partir do 2º vídeo (`"resolucao": "720p"`) |
| Música | nenhuma (ela coloca no YouTube) |
| Ordem | do mais barato ao mais sofisticado; respeitar teto de preço pedido |

## Estrutura

| Pasta | O que é |
|---|---|
| `.claude/skills/video-ofertas/` | skill principal: coleta, gerador, instruções |
| `.claude/skills/editar-video/` | herdada do cpcannAUTOMACAO: legenda sincronizada em vídeo falado (Whisper) |
| `projetos/<data>-<tema>/` | dados de cada vídeo (`produtos.json`, `urls.json`, `descricao.txt`); o MP4 fica fora do git |
| `mods/video-custo/` | cópia versionada do mod que mostra, acima do prompt, quanto cada vídeo gasta do limite (5 h, semana, sessão). O carregado de verdade fica em `~/.claude/dev-mods/<sessão>/video-custo` |
| `piloto/` | primeiro teste do layout |
| `videos/` | MP4 finais (ignorados pelo git) |

## Histórico

- **2026-10-07** — 1º vídeo: 25 guarda-roupas, R$ 293 a R$ 2.152, 13 min 15 s, 1080p. Custo medido: ~5% da janela de 5 h, 1% da semana (inclui a descoberta do método de coleta; os próximos devem sair mais baratos).

## Cuidados

- Nunca inventar preço ou medida; tudo vem do anúncio no dia. Preço muda rápido: o vídeo avisa "preços sujeitos a alteração".
- O navegador embutido está logado na conta do João, não da mãe: os links coletados não são de afiliado.
- Login e senha são sempre digitados pelo usuário.
