# Boutique Móvel · Frigorífico do Sul (site + banco de dados)

Arquivos: `index.html` (o site), `admin.html` (painel de clientes/pedidos), `api/[rota].js` (servidor), `package.json`.

## Publicar (Vercel + banco Neon, grátis para começar)
1. Crie conta em github.com, crie um repositório e envie estes arquivos.
2. Crie conta em vercel.com > Add New > Project > importe o repositório > Deploy.
3. No projeto Vercel: aba **Storage** > Create > **Neon (Postgres)** > conectar ao projeto. Isso cria a variável `DATABASE_URL` sozinha.
4. Em **Settings > Environment Variables**, crie `ADMIN_TOKEN` com uma senha forte (é a senha do painel).
5. Em **Deployments**, clique em Redeploy.
6. Site: `https://SEU-PROJETO.vercel.app` · Painel: `/admin.html`. Domínio próprio: Settings > Domains.

As tabelas são criadas automaticamente no primeiro acesso.
