# Delta — contexto do projeto

App pessoal para registar treinos de ginásio, chamada **Delta**. Um único utilizador (eu). Uso principal: iPhone, durante o treino. Secundário: PC, para consultar estatísticas.

O nome antigo ("Gym Tracker") ficou nos identificadores internos: base de dados IndexedDB `gym-tracker`, prefixo da cache `gym-tracker-` e campo `"app": "gym-tracker"` das cópias de segurança. **Não os mudar**: perdiam-se os treinos guardados, a cache antiga ficava por apagar e as cópias antigas deixavam de ser reconhecidas.

Estou a usar este projeto para aprender. No fim de cada tarefa, explica em poucas linhas o que mudaste e porquê.

## Stack e restrições

- HTML, CSS e JavaScript (ES modules), **sem build step e sem frameworks**.
- Publicado no GitHub Pages a partir da raiz do repositório.
- Persistência local em **IndexedDB** (wrapper pequeno escrito à mão, sem bibliotecas).
- Gráficos (fase v3): Chart.js, **guardado localmente** em `lib/` (não por CDN) para funcionar offline.
- **Não adicionar dependências nem ferramentas novas sem me perguntar primeiro.**
- Mobile-first e responsivo; tem de funcionar também num browser de PC.
- Interface em português de Portugal.

## Segurança

O repositório é **público** (GitHub Pages): tudo o que for commitado fica visível para qualquer pessoa, incluindo o histórico.

- **Nunca commitar tokens, credenciais nem exports de dados** (ex.: as cópias `delta-AAAA-MM-DD.json` do separador Dados).
- O token da sincronização (v4) fica só no dispositivo, guardado pela app; nunca no código, em `plan.json` nem noutro ficheiro do repositório.
- Os treinos vivem no IndexedDB do dispositivo (e, na v4, no repositório privado `gym-data`), nunca neste repositório.
- Se alguma coisa sensível chegar a ser commitada, apagá-la num commit novo não chega (fica no histórico): o token tem de ser revogado.

## Partilha

- A app tem de funcionar **a 100% sem sincronização**. Nenhum ecrã pode depender da v4 nem pedir um token.
- A v4 é opcional e só aparece em **Dados → Sincronização**.
- Antes de partilhar a app com outras pessoas: **edição do plano na app**, guardada localmente no dispositivo, com `plan.json` a servir apenas de plano inicial (fase v5, ver "Fases").

## Design

- Simples e funcional. Cores planas, **sem gradientes**, sem sombras exageradas, sem animações decorativas.
  - Única exceção: o splash de arranque em `index.html` (o logo desenha-se traço a traço e desvanece). Dura menos de 1 s, tocar salta-o e não aparece com `prefers-reduced-motion`.
- Tema escuro por defeito.
- Alvos de toque grandes (mínimo 48 px); vai ser usado com as mãos suadas.
- Uma ação principal por ecrã, bem visível.

### Design system

Tudo está definido em variáveis no topo de `css/styles.css`. **Não usar cores, espaços, raios ou tamanhos de letra soltos**: se faltar um valor, acrescenta-se uma variável.

- **Cores:** tons de cinzento para superfícies e texto, e **uma única cor de destaque**.
  - `--color-bg` `#0e0e10` (fundo), `--color-surface` `#18181b` (cartões, barra, diálogos), `--color-raised` `#232327` (botões secundários, trilhos, − / +), `--color-line` `#303036` (linhas), `--color-text-2` `#8b8b94` (texto secundário), `--color-text` `#f4f4f5` (texto).
  - `--color-accent` `#a3e635` (lima), com texto `--color-on-accent` por cima. Só para a ação principal, a seleção, o separador ativo, o "sobe o peso", o progresso e o foco.
  - Sem cores de estado (vermelho, verde, etc.). Ações destrutivas usam botão secundário e pedem confirmação.
  - Cores de dados: Upper = `--color-upper` (o destaque), Lower = `--color-lower` `#d4d4d8` (grelha de atividade e calendário da v3).
- **Espaçamento:** escala de 8 px, `--space-1` a `--space-6` (8, 16, 24, 32, 48, 64). `--space-half` (4 px) só dentro de controlos compactos (ex.: − valor +, marcadores, grelha de atividade).
- **Cantos:** um único raio, `--radius` (12 px), em tudo. Única exceção: `--radius-cell` (4 px) nos quadrados da grelha de atividade, que medem ~16 px e com 12 px viravam círculos.
- **Profundidade:** sem sombras. A separação faz-se com os tons de cinzento; linhas de 1 px só em campos de texto, no topo da barra de separadores e nos diálogos.
- **Tipografia:** fonte do sistema (`--font`). Tamanhos `--text-xs` a `--text-xl` (13, 15, 17, 22, 28 px); pesos 400 e 600. Números com `tabular-nums` (classe `.tabular`). Campos de texto com pelo menos 16 px (o iOS faz zoom abaixo disso).
- **Toque:** alvos com `--tap-min` (48 px) no mínimo; botões normais com `--tap` (56 px).
- **Componentes:** `.btn` (secundário), `.btn-primary` (no máximo um por ecrã), `.btn-ghost`, `.card` (com `.card-head` para título + valor), `.tag` / `.tag-accent`, `.accent-text`, `.week-bar` (marcadores), `.segmented` / `.segment`, `.caption`, `.title`.
- **Navegação:** barra de separadores fixa em baixo (Treino, Estatísticas, Dados), que respeita a margem segura do iPhone. Fica escondida no ecrã de treino, que tem a sua própria navegação em baixo. Na página de escolha fica visível, com Treino ativo.

## Plano de treino

O plano está em `plan.json` (fonte de verdade; não o dupliques no código). Split upper/lower, 4 treinos por semana. A partir da v5 passa a ser só o plano inicial (ver "Partilha").

- Cada exercício tem `id` estável, `name`, `sets` (séries de trabalho), `repMin`, `repMax` e `step` (incremento de peso em kg).
- As séries de aquecimento **não se registam**.
- Todas as séries de trabalho vão até à falha.
- Os abdominais são um item opcional no **fim do treino de lower**, registado apenas como feito / não feito.
- Halteres: regista-se o peso de **um** haltere.

## Modelo de dados

Cada treino é um registo independente (preparado para mais tarde ser um ficheiro por treino no GitHub):

```json
{
  "id": "2026-12-02T18:30:00.000Z",
  "type": "upper",
  "startedAt": "2026-12-02T18:30:00.000Z",
  "endedAt": "2026-12-02T19:25:12.000Z",
  "exercises": [
    { "id": "incline-db-press", "sets": [ { "kg": 24, "reps": 8 }, { "kg": 24, "reps": 7 } ] }
  ],
  "abs": null
}
```

- `abs`: `true`/`false` em treinos de lower, `null` em upper.
- A duração calcula-se como `endedAt - startedAt`.
- O treino **em curso** também fica gravado (com `endedAt: null`), para não se perder se a app fechar.

## Funcionalidades

### Ecrã principal
De cima para baixo:
- Cabeçalho: logo Δ pequeno + "Delta", com a data por baixo.
- Cartão da streak semanal (regras abaixo): semanas seguidas, quantas foram perfeitas e o progresso da semana em curso (4 marcadores; "2/3", "Semana garantida" aos 3, "Semana perfeita" aos 4).
- Botão "Começar treino", que abre a página de escolha. Se houver um treino por terminar, em vez dele: "Continuar treino" e "Descartar treino" (pede confirmação).
- Grelha de atividade estilo GitHub, só HTML + CSS: colunas = últimas 16 semanas (a atual à direita), linhas = seg–dom. Dia com treino terminado pintado com a cor do tipo (dois no mesmo dia: o último); dia atual com contorno; dias futuros vazios. Os quadrados encolhem com a largura (frações), por isso a grelha cabe em qualquer iPhone. É só de leitura.
- Cartão "Recordes recentes": os 3 últimos recordes, no máximo um por exercício, com data relativa e quanto subiu. Recorde = sessão em que o maior peso de um exercício passa o maior peso de todas as sessões anteriores; a primeira sessão de cada exercício não conta.

### Streak semanal
- Conta **semanas seguidas (segunda a domingo) com pelo menos 3 treinos terminados**. Semanas com 4 ou mais são "perfeitas".
- É **sempre calculada a partir dos treinos** (`computeStreak` em `js/workouts.js`), nunca guardada.
- A **semana em curso não quebra a streak**: enquanto tiver menos de 3, a streak vale as semanas anteriores; ao chegar a 3 ("semana garantida") passa a contar também.
- Uma semana passada com menos de 3 treinos (incluindo nenhum) quebra a streak.
- Primeiro treino de sempre: a streak é 0 até essa semana chegar a 3.
- Só contam treinos terminados (o treino a meio conta quando terminar), pela data de início na hora local. Dois treinos no mesmo dia contam como dois.

### Página de escolha
- Aberta por "Começar treino"; "‹ Voltar" regressa ao ecrã principal.
- Um cartão por tipo (Upper, Lower) com o nº de exercícios, "Última vez há X dias" e a etiqueta "Sugerido" no tipo oposto ao do último treino concluído (sem treinos, nenhum é sugerido).
- Tocar num cartão cria o treino e abre o ecrã de treino.
- Os exercícios vêm sempre do plano (`exercisesFor` / `getPlan`), para a edição do plano (v5) funcionar sem mudanças aqui.

### Ecrã de treino
- Cronómetro do treino no topo. **Calculado a partir de `startedAt`** (o iOS suspende a app com o ecrã bloqueado; não usar um contador incremental).
- Mostra o exercício atual, o alvo (ex.: "2 × 6–8") e o **previous**: as séries da última sessão desse exercício, com a data.
- Uma linha por série de trabalho, com peso e reps:
  - Botões − / + para as reps (passo 1) e para o peso (passo = `step` do exercício).
  - Valores **pré-preenchidos com os da última sessão** (ou vazios se for a primeira vez).
  - Tocar no número abre a edição manual (teclado numérico; aceitar vírgula ou ponto decimal).
- **Dupla progressão:** se na última sessão todas as séries chegaram a `repMax`, mostrar a indicação "sobe o peso".
- Navegação: Anterior, Saltar, Próximo exercício. No último exercício o botão passa a "Terminar treino".
- No lower, antes de terminar, perguntar "Abdominais? Sim / Não".
- Gravar cada alteração imediatamente.

### Estatísticas (fase v3)
- Grelha mensal (estilo calendário) com navegação entre meses. Cada dia com treino fica pintado: uma cor sólida para upper, outra para lower.
- Total de treinos no mês face ao objetivo (4 por semana).
- Gráfico de evolução por exercício (seletor de exercício):
  - Por defeito: peso da melhor série de cada sessão (maior peso; em empate, mais reps).
  - Alternativa: 1RM estimado pela fórmula de Epley, `kg * (1 + reps / 30)`, usando a melhor série da sessão.

### Dados
- Botão para exportar todos os treinos em JSON (e importar), como backup.

## Fases

Trabalha uma fase de cada vez; não avances sem eu pedir.

1. **v1:** ecrã principal, ecrã de treino, persistência em IndexedDB, exportar/importar JSON.
2. **v2:** PWA instalável no iPhone (manifest com `display: standalone`, ícones, service worker com cache offline).
3. **v3:** separador de estatísticas.
4. **v4:** sincronização com um repositório privado `gym-data` via API do GitHub (um ficheiro JSON por treino, token fine-grained guardado no dispositivo). Opcional, em Dados → Sincronização (ver "Partilha").
5. **v5:** edição do plano na app, guardada localmente; `plan.json` passa a ser só o plano inicial. Vem depois da v3, não depende da v4 e é obrigatória antes de partilhar a app.

## PWA e cache offline (v2)

- `sw.js` (na raiz) guarda a app em cache e responde **primeiro com a cache**. A cache chama-se `gym-tracker-<CACHE_VERSION>`.
- **Qualquer alteração publicada a ficheiros da app (incluindo `plan.json`) sobe `CACHE_VERSION` em `sw.js` (`v1`, `v2`, …), no mesmo commit.** Sem isso, o iPhone fica na versão anterior.
- Um ficheiro novo da app entra também na lista `APP_FILES` de `sw.js`.
- Uma versão nova instala-se em segundo plano e só ativa quando eu carrego em "Atualizar" (aviso que não aparece no ecrã de treino) ou quando a app é fechada e reaberta. O separador Dados mostra a versão em uso.
- Os treinos estão no IndexedDB, não na cache: trocar ou apagar a cache não os afeta.
- Em `localhost` o service worker não é registado (para não servir ficheiros antigos durante o desenvolvimento); para o testar, abrir com `?sw` no endereço.
- `manifest.webmanifest` usa caminhos relativos (`"./"`) para funcionar em `/gym-app/` no GitHub Pages e em `/` no PC.
- No iOS, a app instalada no ecrã principal tem armazenamento separado do Safari: os dados passam de um para o outro com Exportar / Importar.
- Margens seguras na app instalada (barra de estado `black-translucent`): o conteúdo usa `env(safe-area-inset-*)`. O iOS 26 desfoca/escurece, nas apps instaladas, a barra de estado e uns 40 pt abaixo dela, e não há CSS que o desligue (confirmado no iPhone). Por isso a margem de cima das páginas, `--page-top`, é a barra de estado + 16 px no browser e + 48 px na app instalada, para o conteúdo começar abaixo dessa zona; a faixa fixa e sólida `.status-bar-bg` tapa tudo acima de `--page-top`. Alturas do ecrã descontam `--page-top`. **Nada transparente nem com `backdrop-filter` no topo.** Em `display-mode: standalone`, o `html` tem `min-height` com `100lvh` por causa de um bug do iOS 26 que encurta o ecrã e deixa a barra de separadores acima do fundo (não o tirar) e `overscroll-behavior: none` (sem "elástico"). Usar `dvh` (nunca `vh`) para alturas do ecrã.

## Identidade visual

- `logo.svg` (traços, usado no splash) e `icon.svg` (base dos ícones) são a fonte do logo.
- Os PNG de `icons/` (180 para o iOS, 192 e 512 para o manifest, sem cantos arredondados) e de `splash/` (imagens de arranque do iOS, só com `--color-bg`, uma por tamanho de iPhone) são gerados. **Se `icon.svg` ou a cor de fundo mudarem, voltar a gerá-los** com `powershell -ExecutionPolicy Bypass -File tools\make-images.ps1` (usa o Edge do Windows em modo headless; não instala nada).
- Um iPhone novo com outro tamanho de ecrã: acrescenta-se à lista do script e a etiqueta `apple-touch-startup-image` que ele imprime vai para o `<head>`.

## Convenções

- Commits pequenos, um por funcionalidade, com mensagens em português.
- Código legível e comentado onde não for óbvio; prefiro clareza a abstrações.
- Antes de uma alteração grande ou de mudar o modelo de dados, explica o plano e espera pela minha confirmação.
