# Rumo do João

App pessoal (PWA) de tarefas, evolução e semana. Abre em https://jomaahh.github.io/RUMO/ e instala na tela de início do iPhone.

- Os dados **não** ficam aqui: ficam no repositório privado `Rumo-dados` (`data.json`). O app lê e grava com um token do GitHub guardado só no aparelho.
- `cal.ics`: calendário das aulas e compromissos, assinado pelo app Calendário do iPhone. É gerado a partir do `Rumo-dados` (`node scripts/gerar-ics.mjs ../rumo/cal.ics`).
- `scriptable/Rumo.js`: widget da tela de início, pelo app grátis Scriptable.
