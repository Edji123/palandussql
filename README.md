# Palandus SQL

Jogo visual para **aprender SQL**, pensado para estudantes: uma cidade em pixel-art onde cada tabela da base de dados é um lugar, e cada linha é uma pessoa. Escreve uma consulta e vê o mundo reagir.

🌐 **Online:** https://palandu.vercel.app

## O que inclui

| Página | Ficheiro | Para quê |
|---|---|---|
| Jogo | `index.html` | Cidade, telemóvel virtual, escola, desafios de SQL |
| Painel | `painel.html` | Painel de administração |
| Moderador | `moderador.html` | Ferramentas de moderação |
| Porta dos Fundos | `porta.html` | Acesso técnico interno |
| Server Core | `server-core.html` | Núcleo do servidor |

## Como funciona

- Cada **tabela** é um edifício (hospital, banco, escola, polícia, salão de festas…).
- Cada **linha** é uma personagem; `SELECT`, `WHERE`, `COUNT`, `JOIN`, `INSERT`, `UPDATE`, `DELETE`… alteram o que vês no mapa.
- Pessoas e animais decorativos (varredor, crianças a brincar, cão, gato, pombos…) dão vida ao bairro, mas **não fazem parte da base de dados** nem contam nos resultados.
- Existe também a vista 3D (**Maquete**), o **Modelo** de dados, o **Lab** e a secção **Aprender**.

## Tecnologias

- HTML, CSS e JavaScript puro (cada página é um único ficheiro)
- Gráficos em pixel-art desenhados por código (canvas)
- [Supabase](https://supabase.com) (base de dados e autenticação)
- [Vercel](https://vercel.com) (alojamento)

## Publicar

1. Substitui os ficheiros `.html` neste repositório.
2. A Vercel faz o deploy automaticamente a cada alteração.
3. O ficheiro `vercel.json` configura as rotas.

## Notas

- A chave pública (`sb_publishable_…`) do Supabase pode estar no código; **nunca** coloques chaves secretas (`service_role`) aqui.
- Em modo convidado só podes ver o cenário; entra com conta para jogar.

## Licença

Projeto educativo. Todos os direitos reservados ao autor, salvo indicação em contrário.
