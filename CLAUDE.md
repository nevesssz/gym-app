# Delta Growth — contexto do projeto

App pessoal para registar treinos de ginásio, chamada **Delta Growth** (nome curto: **Delta**, o que aparece no ecrã principal do iPhone). Um único utilizador (eu). Uso principal: iPhone, durante o treino. Secundário: PC, para consultar estatísticas.

O nome antigo ("Gym Tracker") ficou nos identificadores internos: base de dados IndexedDB `gym-tracker`, prefixo da cache `gym-tracker-` e campo `"app": "gym-tracker"` das cópias de segurança. **Não os mudar**: perdiam-se os treinos guardados, a cache antiga ficava por apagar e as cópias antigas deixavam de ser reconhecidas.

Estou a usar este projeto para aprender. No fim de cada tarefa, explica em poucas linhas o que mudaste e porquê.

## Stack e restrições

- HTML, CSS e JavaScript (ES modules), **sem build step e sem frameworks**.
- Publicado no GitHub Pages a partir da raiz do repositório.
- Persistência local em **IndexedDB** (wrapper pequeno escrito à mão, sem bibliotecas).
- Gráficos: Chart.js 4 (`lib/chart.umd.min.js`, licença MIT), **guardado localmente** (não por CDN) e na cache do service worker, para funcionar offline. Só é carregado quando se abrem as Estatísticas. Sem adaptador de datas: o eixo X usa as datas das sessões formatadas à mão.
- **Não adicionar dependências nem ferramentas novas sem me perguntar primeiro.**
- Mobile-first e responsivo; tem de funcionar também num browser de PC.
- Interface em português de Portugal.

## Segurança

O repositório é **público** (GitHub Pages): tudo o que for commitado fica visível para qualquer pessoa, incluindo o histórico.

- **Nunca commitar tokens, credenciais nem exports de dados** (ex.: as cópias `delta-AAAA-MM-DD.json` da secção "Cópia de segurança" do Histórico).
- O token da sincronização (v4) fica só no dispositivo, guardado pela app; nunca no código, em `plan.json` nem noutro ficheiro do repositório.
- Os treinos vivem no IndexedDB do dispositivo (e, na v4, no repositório privado `gym-data`), nunca neste repositório.
- **O perfil (nome, altura, data de nascimento, pesagens) é dado pessoal:** fica só no IndexedDB do dispositivo e nas cópias de segurança. Nunca no código, em ficheiros do repositório, em valores por defeito, em comentários nem em exemplos (o perfil vazio é tudo `null` / `[]`). Nos testes usam-se valores inventados.
- `exercises.json` e `plan.json` são públicos (incluem, por exemplo, nomes de ginásios nas variantes). As variantes, os exercícios criados, os treinos guardados e outras alterações feitas na app ficam só no IndexedDB do dispositivo.
- Se alguma coisa sensível chegar a ser commitada, apagá-la num commit novo não chega (fica no histórico): o token tem de ser revogado.

## Partilha

- A app tem de funcionar **a 100% sem sincronização**. Nenhum ecrã pode depender da v4 nem pedir um token.
- A v4 é opcional e só aparece em **Histórico → Sincronização** (uma secção no fundo do Histórico, ao lado da "Cópia de segurança").
- Os treinos já se criam e editam na app (v5), guardados localmente no dispositivo, com `plan.json` a servir apenas de plano inicial. Antes de partilhar a app com outras pessoas falta ainda renomear e arquivar exercícios da biblioteca (ver "Fases").

## Design

- Simples e funcional. Cores planas, **sem gradientes**, sem sombras exageradas, sem animações decorativas. Só há duas animações, e nenhuma aparece com `prefers-reduced-motion`:
  - O splash de arranque em `index.html` (o logo desenha-se traço a traço e desvanece). Dura menos de 1 s e tocar salta-o.
  - As **transições entre ecrãs** (`showScreen(name, motion)` em `js/app.js`; CSS em "Transições entre ecrãs", no fim de `css/styles.css`), que dizem para onde se foi:
    - `forward` (a página nova entra da direita): entrar num sub-ecrã. Início → Escolha → Pré-visualização → Editor / Seletor / Treino, "Continuar treino", Treino → Resumo, Histórico / Estatísticas → Detalhe, Histórico → Perfil.
    - `back` (entra da esquerda): todos os "‹ …", Cancelar, "‹ Sair" do treino, "Concluir" do resumo, voltar depois de gravar ou apagar.
    - `fade`: entre separadores. `none`: redesenhar o mesmo ecrã (Desfazer, importar, Editar séries, mudar de mês) e o arranque.
    - Com a View Transitions API (`document.startViewTransition`, Safari 18+): as duas páginas deslizam 25 % da largura e trocam por fade, em 200 ms (fade entre separadores: 150 ms). A barra de separadores, a faixa da barra de estado e o aviso têm `view-transition-name` próprio e ficam parados. O `data-motion` no `<html>` escolhe a animação.
    - Sem a API: só o ecrã novo entra (classes `enter-forward` / `enter-back` / `enter-fade`).
    - Com a API, o ecrã só muda no frame seguinte: `showScreen` devolve uma promessa e as funções `go…` esperam por ela (ex.: o "Desfazer" só aparece depois de o ecrã mudar). Os callbacks passados aos ecrãs são sempre `() => go…(…)`, porque um listener de clique passava o evento como primeiro argumento.
- Tema escuro por defeito.
- Alvos de toque grandes (mínimo 48 px); vai ser usado com as mãos suadas.
- Uma ação principal por ecrã, bem visível.

### Design system

Tudo está definido em variáveis no topo de `css/styles.css`. **Não usar cores, espaços, raios ou tamanhos de letra soltos**: se faltar um valor, acrescenta-se uma variável.

- **Cores:** tons de cinzento para superfícies e texto, e **uma única cor de destaque**.
  - `--color-bg` `#0e0e10` (fundo), `--color-surface` `#18181b` (cartões, barra, diálogos), `--color-raised` `#232327` (botões secundários, trilhos, − / +), `--color-line` `#303036` (linhas), `--color-text-2` `#8b8b94` (texto secundário), `--color-text` `#f4f4f5` (texto).
  - `--color-accent` `#a3e635` (lima), com texto `--color-on-accent` por cima. Só para a ação principal, a seleção, o separador ativo, o "sobe o peso", o progresso e o foco.
  - Sem cores de estado (vermelho, verde, etc.). Ações destrutivas usam botão secundário e pedem confirmação (diálogo da app, `js/dialog.js`). Exceção: quando a ação se pode desfazer, acontece logo e mostra um aviso com "Desfazer" durante uns segundos (`js/toast.js`), como apagar um treino no Histórico. Nunca os diálogos nativos do browser (`confirm`, `alert`).
  - Dias com treino (grelha de atividade e calendário das Estatísticas): `--color-trained` (o destaque), com `--color-on-accent` por cima. Os treinos têm nomes livres, por isso não há uma cor por treino.
  - O Chart.js desenha num canvas, que não lê variáveis CSS: as cores e tamanhos do gráfico são lidos das variáveis com `getComputedStyle` (nunca escritos à mão).
- **Espaçamento:** escala de 8 px, `--space-1` a `--space-6` (8, 16, 24, 32, 48, 64). `--space-half` (4 px) só dentro de controlos compactos (ex.: − valor +, marcadores, grelha de atividade).
- **Cantos:** um único raio, `--radius` (12 px), em tudo. Única exceção: `--radius-cell` (4 px) nos quadrados da grelha de atividade, que medem ~16 px e com 12 px viravam círculos.
- **Profundidade:** sem sombras. A separação faz-se com os tons de cinzento; linhas de 1 px só em campos de texto, no topo da barra de separadores e nos diálogos.
- **Tipografia:** fonte do sistema (`--font`). Tamanhos `--text-xs` a `--text-xl` (13, 15, 17, 22, 28 px); pesos 400 e 600. Números com `tabular-nums` (classe `.tabular`). Campos de texto com pelo menos 16 px (o iOS faz zoom abaixo disso).
- **Toque:** alvos com `--tap-min` (48 px) no mínimo; botões normais com `--tap` (56 px).
- **Movimento:** só nas transições entre ecrãs: `--motion-slide` (200 ms), `--motion-fade` (150 ms), `--motion-distance` (25 %) e `--motion-ease`.
- **Componentes:** `.btn` (secundário), `.btn-primary` (no máximo um por ecrã), `.btn-ghost`, `.card` (com `.card-head` para título + valor), `.card-button` (cartão inteiro tocável), `.tag` / `.tag-accent`, `.accent-text`, `.week-bar` (marcadores), `.bottom-bar` (barra fixa em baixo com a ação do ecrã; `.bottom-bar-tabbar` quando há barra de separadores), `.toast` (aviso com "Desfazer"), `.segmented` / `.segment`, `.select` (dentro de `.select-wrap`, que desenha a seta), `.progress` (barra de progresso), `.month-nav` (‹ mês ›), `.calendar` / `.cal-day`, `.caption`, `.title`, `.field` + `.text-input` (campo com etiqueta), `.form-row` (campos lado a lado), `.form-error` (erro de um formulário, sem cor de estado), `.routine-list` / `.routine-item` (lista com ↑ ↓ ×, `js/exercise-list.js`), `.pick-item` (exercício do seletor, com a marca de escolhido).
- **Navegação:** barra de separadores fixa em baixo (Treino, Estatísticas, Histórico), que respeita a margem segura do iPhone. Fica escondida no ecrã de treino, no resumo do treino, na pré-visualização, no editor de treinos e no seletor de exercícios, que têm a sua própria barra em baixo. Nos sub-ecrãs (página de escolha, detalhe de um treino, perfil) fica visível, com o separador de onde vieram ativo, e há um "‹ Voltar" / "‹ Histórico" / "‹ Estatísticas" no topo.

## Biblioteca de exercícios (`js/library.js`)

- `exercises.json` é a **semente** da biblioteca: grupos musculares (`muscles`: `id`, `name`) e exercícios (`exercises`).
- Cada exercício tem `id`, `name`, `muscle`, `step` (incremento de peso em kg), os valores por defeito `sets` (séries de trabalho), `repMin`, `repMax` e, opcionalmente, `variants` (`[{ id, name, step? }]`). Os abdominais têm `"type": "done"` (feito / não feito, sem peso).
- A biblioteca vive no IndexedDB (store `meta`, chave `library`), para se poder alterar na app (nesta fase: criar variantes e criar exercícios, no seletor de exercícios). No primeiro arranque copia-se o `exercises.json`; nos seguintes acrescentam-se só os `id` novos (exercícios, grupos musculares, variantes). **O que está no dispositivo nunca é alterado nem apagado pela semente.**
- **Os `id` dos exercícios são estáveis e nunca mudam.** Os treinos feitos e os treinos guardados (e, na v4, os ficheiros do `gym-data`) referem os exercícios pelo `id`: mudá-lo separava o histórico desse exercício (previous, recordes, evolução). Para mudar o nome, muda-se só `name`; um exercício novo leva um `id` novo.
- Um exercício criado na app leva um `id` tirado do nome, como as variantes ("Remada T" → `remada-t`; repetido → `-2`), e não pode ter o nome de outro exercício.
- O grupo muscular (`muscle`) aparece no seletor de exercícios e no seletor da evolução das Estatísticas (os exercícios agrupam-se por ele).

### Variantes
- Variante = o mesmo exercício noutro ginásio ou noutro conjunto de cabos. **Os pesos não são comparáveis entre variantes.**
- A variante `padrao` ("Padrão") existe sempre: um exercício sem `variants` só tem essa; quando tem `variants`, a `padrao` está sempre na lista.
- Os `id` das variantes também são estáveis. Uma variante criada na app leva um `id` tirado do nome ("Ginásio Norte" → `ginasio-norte`; repetido → `-2`).
- Uma variante pode ter `step` próprio (outra máquina, outros incrementos); sem ele usa-se o do exercício (`stepFor`).
- Previous, pré-preenchimento, "sobe o peso", recordes e gráficos são **sempre calculados por (exercício, variante)**.

## Treinos guardados (`js/routines.js`)

Na interface chamam-se "treinos"; no código chamam-se **routines**, para não se confundirem com os treinos feitos (`workouts`, o registo de uma sessão). Objetivo: 4 treinos por semana.

- Vivem no IndexedDB (store `meta`, chave `routines`): uma lista pela ordem da página de escolha. Cada um: `{ id, name, abs, exercises: [{ id, sets?, repMin?, repMax? }] }`.
  - `exercises`: pela ordem do treino, cada um refere um exercício da biblioteca pelo `id`. `sets` / `repMin` / `repMax` só existem quando são diferentes dos da biblioteca (`compactEntry`); o nome, o `step` e as variantes vêm sempre da biblioteca (`withTarget` em `js/library.js`).
  - `abs`: `true` = no fim do treino pergunta "Abdominais? Sim / Não" (item opcional, registado só como feito / não feito).
  - `id`: `upper` e `lower` nos que vêm do `plan.json` (são os ids dos treinos antigos, que só tinham `type`); a data de criação (ISO) nos criados na app.
- `plan.json` é só o **plano inicial** (split upper/lower): na primeira execução cria o Upper (sem abdominais) e o Lower (com abdominais) e não volta a ser lido. Mudar o `plan.json` não muda os treinos de quem já abriu a app.
- Cada exercício aparece no máximo uma vez num treino (o seletor não deixa escolher os que já lá estão). Os abdominais (`"type": "done"`) não entram na lista: são o interruptor `abs`.
- As séries de aquecimento **não se registam**.
- Todas as séries de trabalho vão até à falha.
- Halteres: regista-se o peso de **um** haltere.

## Modelo de dados

Cada treino é um registo independente (preparado para mais tarde ser um ficheiro por treino no GitHub):

```json
{
  "id": "2026-12-02T18:30:00.000Z",
  "routine": {
    "id": "upper", "name": "Upper", "abs": false,
    "exercises": [ { "id": "incline-db-press", "sets": 2, "repMin": 6, "repMax": 8 } ]
  },
  "startedAt": "2026-12-02T18:30:00.000Z",
  "endedAt": "2026-12-02T19:25:12.000Z",
  "exercises": [
    { "id": "incline-db-press", "variant": "padrao", "sets": [ { "kg": 24, "reps": 8 }, { "kg": 24, "reps": 7 } ] }
  ],
  "abs": null
}
```

- `routine`: o que foi planeado, copiado do treino guardado quando o treino começou (`snapshotOf`), com o alvo sempre escrito e a lista tal como ficou na pré-visualização ("Só desta vez" incluído). Mudar ou apagar o treino guardado depois não altera o passado. O ecrã de treino, o nome nas listas, o alvo e o resumo das reps no Histórico vêm daqui.
- **Os registos de antes dos treinos guardados não têm `routine`, têm `"type": "upper" | "lower"`.** A regra aplica-se ao ler (`routineOf` / `workoutName` / `workoutExercises` em `js/workouts.js`): o plano é o do treino guardado com esse `id` (o Upper / Lower de hoje) e `abs` é `true` no lower. Nunca são reescritos para acrescentar `routine`.
- `routine.id` liga o treino feito ao treino guardado ("Última vez há X dias" na escolha e na pré-visualização; `findLastOfRoutine`).
- `variant`: o `id` da variante em que o exercício foi feito. Os registos novos gravam-no sempre. **Os registos de antes das variantes não o têm e contam como `padrao`**: a regra aplica-se ao ler (`variantOf` em `js/progress.js`), e os treinos guardados nunca são reescritos para o acrescentar. Um treino antigo só ganha o campo se for editado no Histórico.
- Cada exercício aparece no máximo uma vez por treino, com uma variante.
- `abs`: `true`/`false` nos treinos com abdominais no fim (`routine.abs`), `null` nos outros.
- A duração calcula-se como `endedAt - startedAt`.
- O treino **em curso** também fica gravado (com `endedAt: null`), para não se perder se a app fechar.

## Funcionalidades

### Ecrã principal
De cima para baixo:
- Cabeçalho: logo Δ pequeno + "Delta Growth", com a data por baixo.
- Cartão dos foguinhos (regras abaixo): chama (traço na cor de destaque; cinzenta com 0), o número e o prazo para não os perder ("Treina até terça-feira", "Treina até amanhã", "Treina hoje para não os perderes"). Com 0: "O primeiro treino acende o primeiro foguinho" ou, se já houve treinos, "Treina para recomeçar a contagem".
- Cartão da semana em curso (seg–dom), só com o progresso: "Esta semana · 2/4" e 4 marcadores; aos 4 ou mais, "Semana perfeita".
- Botão "Começar treino", que abre a página de escolha. Se houver um treino por terminar, em vez dele: "Continuar treino" e "Descartar treino" (pede confirmação).
- Grelha de atividade estilo GitHub, só HTML + CSS: colunas = últimas 16 semanas (a atual à direita), linhas = seg–dom. Dia com treino terminado pintado com a cor de destaque (o nome do treino no `title`); dia atual com contorno; dias futuros vazios. Os quadrados encolhem com a largura (frações), por isso a grelha cabe em qualquer iPhone. É só de leitura.
- Cartão "Recordes recentes": os 3 últimos recordes, no máximo um por exercício, com data relativa e quanto subiu. Recorde = sessão em que o maior peso de um exercício passa o maior peso de todas as sessões anteriores; a primeira sessão de cada exercício não conta.

### Foguinhos
Substituíram a streak semanal (semanas seguidas com 3 ou mais treinos), que já não existe.
- **Cada treino terminado soma 1.** Dois treinos no mesmo dia somam 2.
- A contagem **perde-se quando passam 3 dias de calendário seguidos sem treinar**: podem-se 2 dias de descanso seguidos. Entre dois dias com treino há no máximo 3 dias de distância (treino no sábado → ainda dá na terça; na quarta já são 0). O prazo é o dia do último treino + 3 (`REST_DAYS_ALLOWED` = 2).
- São **sempre calculados a partir dos treinos** (`computeFlames` em `js/workouts.js`), nunca guardados: editar, apagar ou importar treinos atualiza-os sozinho.
- Só contam treinos terminados (o treino a meio conta quando terminar), pela data de início na hora local: um treino que passa a meia-noite conta no dia em que começou.
- Os dias comparam-se pelo ano/mês/dia locais (`dayNumber`, com `Date.UTC`), nunca dividindo milissegundos por 24 h: os dias da mudança de hora têm 23 h (fim de março) ou 25 h (fim de outubro).

### Página de escolha (`js/choose-screen.js`)
- Aberta por "Começar treino"; "‹ Voltar" regressa ao ecrã principal.
- Um cartão por treino guardado, pela ordem guardada: nome, nº de exercícios (+ abdominais) e "Última vez há X dias" / "Ainda não feito". Não há treino sugerido.
- Tocar num cartão **não** começa o treino: abre a pré-visualização desse treino.
- "+ Novo treino" no fim abre o editor; sem treinos guardados é a ação principal do ecrã.

### Pré-visualização (`js/preview-screen.js`)
Fluxo para começar um treino: Início → "Começar treino" → página de escolha → pré-visualização → "Começar treino" → ecrã de treino.
- Nome do treino, nº de exercícios e "Última vez há X dias".
- Lista dos exercícios pela ordem do treino, cada um com o alvo (ex.: "2 × 6–8"), o peso da última sessão (o maior; "—" se nunca foi feito) e "↑ Sobe o peso" quando a dupla progressão o indica. Com `abs`, os abdominais no fim, como opcionais.
- O peso e o "sobe o peso" são os da variante que vai ficar escolhida no treino (a da última sessão); nos exercícios com variantes, o nome dela aparece junto ao alvo.
- **"Alterar lista"** (↔ "Concluído"): reordenar (↑ ↓), remover (×) e "+ Adicionar exercícios" (seletor). As alterações ficam numa cópia; enquanto for diferente da guardada aparece "Lista alterada para este treino · Repor". Com a lista vazia, "Começar treino" fica desativado.
- **"Editar treino"** abre o editor do treino guardado; ao gravar, a pré-visualização volta redesenhada (a cópia alterada perde-se); "Cancelar" volta como estava.
- "Começar treino" numa barra fixa em baixo (sem barra de separadores); "‹ Voltar" regressa à página de escolha.
- Só pode haver um treino a meio. Se já houver um, antes de criar outro pergunta: "Continuar esse treino" / "Descartar e começar este" / "Cancelar". Não há "terminar esse": sem a hora da última série, a duração ficava errada.
- Com a lista alterada, pergunta a seguir **"Manter alterações?"**: "Só desta vez" (o treino feito leva a lista alterada; o guardado fica igual) / "Guardar no treino" (grava a lista no treino guardado) / "Cancelar". Sem alterações, começa logo. O treino a meio só é descartado depois das duas respostas.

### Editor de treinos (`js/routine-editor.js`)
- Aberto por "+ Novo treino" (página de escolha) ou "Editar treino" (pré-visualização). Trabalha sobre uma cópia; só grava com "Guardar". "Cancelar" volta ao ecrã de onde se veio, sem pedir confirmação (como "Editar séries" no Histórico).
- Nome (obrigatório, sem repetir o de outro treino, sem contar maiúsculas nem acentos), lista dos exercícios com ↑ ↓ ×, "+ Adicionar exercícios" (seletor) e "Abdominais no fim" (Não / Sim). Pelo menos um exercício. Erros num `.form-error` por cima dos botões.
- Tocar nas séries × reps de um exercício abre um diálogo (Séries, Reps mínimas, Reps máximas; mostra os valores da biblioteca). Só fica guardado o que for diferente da biblioteca.
- **Reordenar com setas ↑ ↓ e não a arrastar:** no iPhone o arrastar confunde-se com o scroll e dispara sem querer com as mãos suadas; cada toque numa seta move uma posição. ↑ no primeiro e ↓ no último ficam desativados.
- **"Apagar treino"** (só ao editar): sai logo, volta à página de escolha e mostra "Treino apagado · Desfazer" durante 6 s (repõe-no no mesmo lugar). Os treinos feitos com ele não mudam (têm a sua cópia em `routine`).

### Seletor de exercícios (`js/exercise-picker.js`)
- Ecrã próprio, aberto pelo editor ou pela pré-visualização ("Alterar lista"); ao sair volta a esse ecrã sem o redesenhar (o que lá estava fica).
- Lista com scroll dos exercícios da biblioteca (sem os "feito / não feito"), agrupada por grupo muscular pela ordem da biblioteca; no fim, "Outros" (grupo desconhecido). Pesquisa presa no topo, sem acentos nem maiúsculas, no nome do exercício ou do grupo.
- Escolhem-se vários (✓ na cor de destaque); entram no fim da lista pela ordem em que foram tocados. Os que já estão no treino aparecem desativados ("No treino"). Barra em baixo: "Cancelar" / "Adicionar (N)".
- "+ Criar exercício" no fim: formulário no mesmo ecrã com nome (sem pesquisa com resultados, começa com o que se pesquisou), grupo muscular, incremento de peso (2,5) e séries / reps por defeito (2 × 6–8). Grava na biblioteca e volta à lista com o exercício novo já escolhido.

### Ecrã de treino
- Cronómetro do treino no topo. **Calculado a partir de `startedAt`** (o iOS suspende a app com o ecrã bloqueado; não usar um contador incremental).
- Mostra o exercício atual, o alvo (ex.: "2 × 6–8") e o **previous**: as séries da última sessão desse exercício, com a data.
- Uma linha por série de trabalho, com peso e reps:
  - Botões − / + para as reps (passo 1) e para o peso (passo = `step` do exercício).
  - Valores **pré-preenchidos com os da última sessão** (ou vazios se for a primeira vez).
  - Tocar no número abre a edição manual (teclado numérico; aceitar vírgula ou ponto decimal).
- **Séries + / −** ("Séries neste treino − n +", por baixo das séries): valem só para esta sessão (o treino guardado e o `routine` do treino feito não mudam; o resumo no fim pergunta se se quer atualizar o treino).
  - "+" acrescenta uma série no fim, com o peso da última e as reps vazias (só conta quando tiver reps). "−" tira a última. Mínimo 1, máximo 10 (`MAX_SETS`).
  - Se a série tirada tinha peso ou reps à vista (mesmo pré-preenchidos), mostra "Série removida · Desfazer" durante 6 s, por cima da barra de baixo; o aviso sai ao mudar de exercício ou ao sair. Vazia, sai sem aviso.
  - Tirar uma série só grava o exercício se ele já estiver registado neste treino (não regista os valores pré-preenchidos das outras, como o "Saltar").
  - O nº de séries escolhido fica no `meta` (chave `activeSets`, ao lado da posição no treino, `activeExercise`) para retomar igual se a app fechar; as duas chaves apagam-se ao terminar ou descartar o treino.
  - Ao abrir um exercício: o nº escolhido com − / +; senão o do alvo, ou mais se já houver mais séries registadas (`rowCount`).
- **Dupla progressão:** se na última sessão todas as séries chegaram a `repMax`, mostrar a indicação "sobe o peso".
- **Variante:** seletor (`<select>` nativo) entre o alvo e o previous, só nos exercícios com variantes; a última opção é "＋ Nova variante…". Nos exercícios sem variantes há um "+ Variante" ao lado do nome para criar a primeira (cria também a "Padrão").
  - Ao abrir o exercício: a variante já registada neste treino; senão, a da última sessão desse exercício (calculada, não guardada).
  - Mudar de variante sem séries registadas neste treino: previous, pré-preenchimento e "sobe o peso" passam a ser os da nova. Com séries registadas: os valores ficam e só muda a variante (grava logo).
  - Criar uma variante: diálogo da app (`askForm` em `js/dialog.js`) com o nome e o incremento de peso (pré-preenchido com o do exercício; só se guarda se for diferente). Grava na biblioteca e fica escolhida.
  - O − / + do peso usa o `step` da variante, se tiver um.
- Os exercícios, a ordem e o alvo vêm do próprio treino feito (`workoutExercises`, a partir de `routine`), não do treino guardado: editá-lo a meio não mexe no treino em curso. Etiqueta no topo: "Nome do treino · 3/8".
- Navegação: Anterior, Saltar, Próximo exercício. No último exercício o botão passa a "Terminar treino".
- Nos treinos com abdominais no fim (`routine.abs`), antes de terminar, perguntar "Abdominais? Sim / Não". Nos outros, confirmar "Terminar treino?" (protege de um duplo toque em "Próximo" no penúltimo exercício).
- Ao terminar, grava o treino e abre o Resumo (ver abaixo).
- Gravar cada alteração imediatamente.

### Resumo do treino (`js/summary-screen.js`)
- Abre logo depois de "Terminar treino", com o treino já gravado (fechar a app aqui não perde nada; o treino está no Histórico). Sem barra de separadores; "Concluir" (ação principal) volta à página inicial.
- "Treino concluído", nome e data; cartão com duração, total de séries, recordes, abdominais (se o treino os tinha) e "Não registados: …" (exercícios planeados sem séries).
- Por exercício registado: variante (nos que têm variantes) e alvo deste treino, "Anterior (data): …" (a sessão anterior na mesma variante) e cada série comparada com a do mesmo número dessa sessão (`compareSetDetail`): **↑ peso**, **↑ reps** (mesmo peso, mais reps), **=** e **↓**. Só as subidas usam a cor de destaque. Sem série anterior, sem marca.
- Etiqueta "Recorde · +X kg" (a mesma definição do ecrã principal) e a nota "Próxima vez: ↑ Sobe o peso" quando a dupla progressão o indica (`shouldIncrease` com o alvo deste treino: todas as séries planeadas feitas e todas em `repMax`).
- **Nº de séries diferente do treino guardado** (o de agora, não a cópia em `routine`; `setCountChanges`): cartão com os exercícios e o botão secundário "Atualizar treino", que grava só os `sets` desses exercícios (`updateRoutineSets`, com `compactEntry`). Ignorar deixa tudo como está. Exercícios sem séries não contam como diferença; se o treino guardado foi apagado, ou o exercício não está nele, não há pergunta.

### Estatísticas (separador, `js/stats-screen.js`)
Só contam treinos terminados. Sem nenhum, o separador mostra apenas um cartão a dizer que as estatísticas aparecem depois do primeiro treino. De cima para baixo:
- **Mês à vista** ("‹ Dezembro de 2026 ›"): controla o resumo e o calendário. Abre no mês atual ao tocar no separador; ao voltar do detalhe de um treino fica no mesmo mês. Não passa do mês atual nem para antes do mês do primeiro treino.
- **Resumo do mês** (`monthSummary` em `js/workouts.js`):
  - Treinos feitos face ao objetivo do mês: 4 por cada 7 dias, arredondado (`monthGoal`: 16, 17 ou 18), com barra de progresso.
  - Duração média ("—" sem treinos).
  - Semanas perfeitas (4+ treinos, seg–dom). Cada semana conta no mês da sua quinta-feira (onde tem a maioria dos dias), por isso nunca conta em dois meses; a semana em curso só conta quando chegar aos 4.
- **Calendário** seg–dom: dias com treino pintados com a cor de destaque, dia atual com contorno. Fica fora de um cartão para cada dia medir ≥ 48 px num iPhone de 375 px. Tocar num dia com treino abre o detalhe do Histórico ("‹ Estatísticas" volta); com dois treinos no mesmo dia, pergunta qual (diálogo da app).
- **Evolução por exercício:**
  - Seletor (`<select>` nativo) só com os exercícios que têm registos, agrupados por grupo muscular e pela ordem da biblioteca (um exercício pode estar em vários treinos guardados); no fim, "Outros" (grupo desconhecido ou fora da biblioteca, com o `id` como nome).
  - Por baixo, seletor de variante com as variantes desse exercício que têm registos (pela ordem da biblioteca), só se houver mais de uma. O gráfico, o valor e a tabela são sempre de uma variante. Ao mudar de exercício fica a última variante usada. Sem seletor e com uma variante que não é a padrão, o nome dela aparece na legenda.
  - Gráfico de linha (cor de destaque, sem preenchimento nem animação). Por defeito: peso da melhor série de cada sessão (maior peso; em empate, mais reps). Alternativa ("1RM estimado"): fórmula de Epley, `kg * (1 + reps / 30)`, sobre a melhor série da sessão. Tocar em qualquer ponto mostra a data e a série.
  - Com uma só sessão, mostra o valor em vez de um gráfico de um ponto.
  - Por baixo, tabela com as sessões desse exercício (data e séries), da mais recente para a mais antiga.

### Histórico (separador)
- No topo, um cartão tocável "Perfil" (nome · idade e o peso atual; vazio: "Acrescenta o teu peso, altura e data de nascimento") que abre o perfil (ver abaixo).
- Lista dos treinos terminados, do mais recente para o mais antigo, agrupada por mês: data e hora, nome do treino, duração, nº de exercícios e nº de recordes batidos. O treino a meio não aparece (está no ecrã principal).
- Detalhe de um treino (`js/history-detail.js`):
  - Duração, total de séries, recordes, os abdominais (se o treino os tinha) e o resumo das reps: quantas séries ficaram abaixo, dentro e acima do intervalo do exercício (`repMin`–`repMax` planeados nesse treino; num exercício que não estava planeado, os da biblioteca).
  - Por exercício: a variante (nos exercícios com variantes) e o alvo, a sessão anterior desse exercício na mesma variante (a última **antes** deste treino) e as séries (kg × reps), cada uma comparada com a série com o mesmo número da sessão anterior: ↑ ↓ =. Compara-se o peso e, se for igual, as reps (24 × 6 depois de 22 × 8 é ↑). Sem série anterior, sem seta. Só o ↑ usa a cor de destaque.
  - Exercício com recorde: etiqueta "Recorde · +X kg" (mesma definição do ecrã principal).
- **Editar séries** de um treino passado: campos de kg e reps (sem − / +), remover e acrescentar séries; aparecem todos os exercícios planeados nesse treino, mesmo os não registados. Nos exercícios com variantes, um seletor para corrigir a variante (nos não registados começa na última usada antes desse treino). Só grava com "Guardar"; séries sem peso ou sem reps não contam (a mesma regra do ecrã de treino).
- O detalhe também abre a partir de um dia do calendário das Estatísticas; o botão de voltar leva ao ecrã de onde se veio.
- **Apagar** um treino: sai logo do IndexedDB, a app volta ao ecrã de onde se veio (a lista do Histórico ou as Estatísticas) e mostra "Treino apagado · Desfazer" durante 6 s. Desfazer grava o mesmo registo outra vez. Sem diálogos.
- No fundo, secção **"Cópia de segurança"**: total de treinos, Exportar / Importar em JSON e a versão da app em uso.
  - Formato (versão 4): `{ "app": "gym-tracker", "version": 4, "exportedAt", "library": { muscles, exercises }, "routines", "profile", "workouts" }`. Os treinos vão tal como estão guardados (os antigos sem `variant` e com `type` em vez de `routine`). Ficheiros da versão 3 (sem `profile`), 2 (também sem `routines`) e 1 (também sem `library`) continuam a importar.
  - Importar a biblioteca e os treinos guardados segue a regra dos treinos: **nada é apagado; nos `id` repetidos ganha o ficheiro**, e as variantes juntam-se (as que só existem no dispositivo ficam). Ordem: biblioteca, treinos guardados, perfil, treinos feitos.
  - Perfil, com a mesma regra: os campos do ficheiro com valor ganham (um `null` no ficheiro não apaga o do dispositivo); as pesagens juntam-se por data e, na mesma data, ganha o ficheiro. Um perfil vazio no ficheiro conta como não ter perfil.
  - Como o ficheiro leva o perfil, tem dados pessoais: mais uma razão para nunca o commitar.

### Perfil (`js/profile.js`, `js/profile-screen.js`)
- Sub-ecrã do Histórico ("‹ Histórico"; separador Histórico ativo).
- Cartão do peso: o peso atual (a pesagem mais recente) em destaque, com "Hoje" / "Há 3 dias", "Registar peso" (ação principal do ecrã) e, por baixo, a lista das pesagens da mais recente para a mais antiga (as de outros anos levam o ano), cada uma com ×.
  - Registar peso: diálogo da app (`askForm`) com o peso (pré-preenchido com o último) e a data (`<input type="date">`, hoje por defeito, sem datas futuras). **Uma pesagem por dia**: a mesma data substitui a que lá estava.
  - × numa pesagem: sai logo e mostra "Pesagem apagada · Desfazer" durante 6 s.
- Cartão dos dados: nome, idade, data de nascimento e altura ("—" quando vazios) e "Editar dados", que abre um formulário com Cancelar / Guardar (como "Editar séries"). Todos opcionais; altura entre 50 e 250 cm (inteiro), data de nascimento não futura.
- Dados: `meta.profile = { name, heightCm, birthDate: "AAAA-MM-DD", weights: [{ date: "AAAA-MM-DD", kg }] }`, com as pesagens por ordem de data. As datas são dias locais (`dayToDate`), nunca convertidas para UTC.
- A idade calcula-se ao mostrar (`ageOn`), nunca se guarda. Quem nasceu a 29/02 faz anos a 1/03 nos anos comuns.
- Não entra na sincronização (v4) por agora: decidir quando se fizer a v4.

### Cálculos (`js/progress.js`)
Sessão anterior, variante da última sessão (`lastUsedVariant`), "sobe o peso", melhor série, recordes, comparação entre séries (`compareSet` para ↑ ↓ =, `compareSetDetail` para ↑ peso / ↑ reps), nº de séries diferente do treino guardado (`setCountChanges`), resumo das reps, sessões de um exercício (`exerciseHistory`) e 1RM estimado (`estimatedOneRepMax`) estão em `js/progress.js`: só funções puras (sem DOM nem base de dados), usadas no treino, no resumo do treino, na pré-visualização, no ecrã principal, no Histórico e nas Estatísticas. Tudo o que compara pesos recebe a variante: a primeira sessão de cada (exercício, variante) é o ponto de partida dos recordes, e os "Recordes recentes" mostram no máximo um por exercício, com o nome da variante quando não é a padrão. As regras de dias, semanas e meses (foguinhos, progresso da semana, dias com treino, resumo do mês) estão em `js/workouts.js`. Nada disto se guarda: calcula-se sempre a partir dos treinos, por isso editar ou apagar um treino atualiza tudo sozinho.

## Fases

Trabalha uma fase de cada vez; não avances sem eu pedir.

1. **v1:** ecrã principal, ecrã de treino, persistência em IndexedDB, exportar/importar JSON.
2. **v2:** PWA instalável no iPhone (manifest com `display: standalone`, ícones, service worker com cache offline).
3. **v3 (concluída):** separador de estatísticas (ver "Estatísticas").
4. **v4:** sincronização com um repositório privado `gym-data` via API do GitHub (um ficheiro JSON por treino, token fine-grained guardado no dispositivo). Opcional, em Histórico → Sincronização (ver "Partilha").
   - **Apagar um treino tem de apagar também o ficheiro correspondente no `gym-data`** (senão volta na sincronização seguinte). Editar um treino atualiza o ficheiro. Atenção ao "Desfazer": só se apaga no `gym-data` depois de o aviso desaparecer, ou volta-se a criar o ficheiro ao desfazer.
   - Sincroniza também a biblioteca (um ficheiro, com as variantes e os exercícios criados na app), os treinos guardados (um ficheiro) e os campos `variant` e `routine` dos treinos.
   - O perfil (dados pessoais) fica de fora por agora; decidir na altura.
5. **v5 (concluída, feita antes da v4):** treinos personalizados. Treinos guardados no IndexedDB, criados e editados na app a partir da biblioteca; `plan.json` passa a ser só o plano inicial; criar exercícios na app; alterar a lista na pré-visualização ("Só desta vez" / "Guardar no treino"). Ver "Treinos guardados", "Página de escolha", "Pré-visualização", "Editor de treinos" e "Seletor de exercícios".
6. **v6 (concluída, feita antes da v4 e da v5):** biblioteca de exercícios (`exercises.json` como semente, guardada no IndexedDB) e variantes por exercício (ver "Biblioteca de exercícios").
7. **Mais tarde (obrigatória antes de partilhar a app):** renomear e arquivar exercícios da biblioteca na app (nunca apagar: o histórico depende dos `id`).

## PWA e cache offline (v2)

- `sw.js` (na raiz) guarda a app em cache e responde **primeiro com a cache**. A cache chama-se `gym-tracker-<CACHE_VERSION>`.
- **Qualquer alteração publicada a ficheiros da app (incluindo `plan.json` e `exercises.json`) sobe `CACHE_VERSION` em `sw.js` (`v1`, `v2`, …), no mesmo commit.** Sem isso, o iPhone fica na versão anterior.
- Um ficheiro novo da app entra também na lista `APP_FILES` de `sw.js`.
- Uma versão nova instala-se em segundo plano e só ativa quando eu carrego em "Atualizar" (aviso que não aparece no ecrã de treino) ou quando a app é fechada e reaberta. O Histórico mostra a versão em uso, no fundo da secção "Cópia de segurança".
- Os treinos (feitos e guardados) e a biblioteca estão no IndexedDB, não na cache: trocar ou apagar a cache não os afeta.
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
