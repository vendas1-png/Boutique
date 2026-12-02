const { neon } = require('@neondatabase/serverless');
const crypto = require('crypto');
const sql = neon(process.env.DATABASE_URL);
let pronto;
function init() {
  pronto = pronto || (async () => {
    await sql`CREATE TABLE IF NOT EXISTS clientes (cpf text PRIMARY KEY, nome text NOT NULL, telefone text, endereco text, aceita_ofertas boolean DEFAULT false, lgpd_aceite text, criado_em timestamptz DEFAULT now(), atualizado_em timestamptz DEFAULT now())`;
    await sql`CREATE TABLE IF NOT EXISTS pedidos (id text PRIMARY KEY, cliente_cpf text, valor numeric, pagamento text, kg numeric, entrega text, endereco_entrega text, obs text, itens jsonb, criado_em timestamptz DEFAULT now())`;
    await sql`CREATE TABLE IF NOT EXISTS eventos (id serial PRIMARY KEY, cliente_cpf text, dados jsonb, criado_em timestamptz DEFAULT now())`;
    await sql`ALTER TABLE eventos ADD COLUMN IF NOT EXISTS data_evento date`;
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS eventos_data_uq ON eventos (data_evento)`;
    await sql`ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS data_entrega date`;
    await sql`CREATE TABLE IF NOT EXISTS precos (cod text PRIMARY KEY, preco numeric NOT NULL, atualizado_em timestamptz DEFAULT now())`;
  })();
  return pronto;
}
const dig = s => String(s || '').replace(/\D/g, '');
const tx = (s, n) => String(s == null ? '' : s).slice(0, n);
function admin(req) {
  const t = process.env.ADMIN_TOKEN;
  const a = Buffer.from(req.headers.authorization || ''), b = Buffer.from('Bearer ' + t);
  return !!t && a.length === b.length && crypto.timingSafeEqual(a, b);
}
module.exports = async (req, res) => {
  const rota = req.query.rota;
  try {
    await init();
    if (req.method === 'GET' && rota === 'admin') {
      if (!admin(req)) return res.status(401).json({ erro: 'não autorizado' });
      const clientes = await sql`SELECT * FROM clientes ORDER BY criado_em DESC LIMIT 2000`;
      const pedidos = await sql`SELECT p.*, to_char(p.data_entrega, 'YYYY-MM-DD') AS entrega_dia, c.nome, c.telefone FROM pedidos p LEFT JOIN clientes c ON c.cpf = p.cliente_cpf ORDER BY p.criado_em DESC LIMIT 2000`;
      const eventos = await sql`SELECT e.*, to_char(e.data_evento, 'DD/MM/YYYY') AS dia, c.nome, c.telefone FROM eventos e LEFT JOIN clientes c ON c.cpf = e.cliente_cpf ORDER BY e.criado_em DESC LIMIT 2000`;
      return res.json({ clientes, pedidos, eventos });
    }
    if (rota === 'evento-excluir') {
      if (req.method !== 'POST') return res.status(405).end();
      if (!admin(req)) return res.status(401).json({ erro: 'não autorizado' });
      const id = Number(req.body && req.body.id);
      if (!Number.isInteger(id)) return res.status(400).json({ erro: 'id' });
      await sql`DELETE FROM eventos WHERE id = ${id}`;
      return res.json({ ok: true });
    }
    if (rota === 'precos') {
      if (req.method === 'GET') {
        const r = await sql`SELECT cod, preco FROM precos`;
        res.setHeader('Cache-Control', 'no-store');
        return res.json(Object.fromEntries(r.map(x => [x.cod, Number(x.preco)])));
      }
      if (req.method !== 'POST') return res.status(405).end();
      if (!admin(req)) return res.status(401).json({ erro: 'não autorizado' });
      const L = Array.isArray(req.body && req.body.precos) ? req.body.precos.slice(0, 500) : [];
      for (const it of L) {
        const cod = tx(it && it.cod, 40);
        if (!cod) continue;
        if (it.preco === null) { await sql`DELETE FROM precos WHERE cod = ${cod}`; continue; }
        const p = Number(it.preco);
        if (!(p > 0 && p < 100000)) continue;
        await sql`INSERT INTO precos (cod, preco) VALUES (${cod}, ${p}) ON CONFLICT (cod) DO UPDATE SET preco = EXCLUDED.preco, atualizado_em = now()`;
      }
      return res.json({ ok: true });
    }
    if (req.method === 'GET' && rota === 'agenda') {
      const r = await sql`SELECT to_char(data_evento, 'YYYY-MM-DD') AS d FROM eventos WHERE data_evento >= current_date`;
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ datas: r.map(x => x.d) });
    }
    if (req.method !== 'POST') return res.status(405).end();
    const b = req.body || {}, cpf = dig(b.cpf);
    if (cpf.length !== 11) return res.status(400).json({ erro: 'cpf' });
    if (rota === 'clientes') {
      const nome = tx(b.nome, 120);
      if (nome.length < 3) return res.status(400).json({ erro: 'nome' });
      await sql`INSERT INTO clientes (cpf, nome, telefone, endereco, aceita_ofertas, lgpd_aceite) VALUES (${cpf}, ${nome}, ${tx(b.tel, 30)}, ${tx(b.end, 300)}, ${!!b.mkt}, ${tx(b.lgpd, 40)}) ON CONFLICT (cpf) DO UPDATE SET nome = EXCLUDED.nome, telefone = EXCLUDED.telefone, endereco = EXCLUDED.endereco, aceita_ofertas = EXCLUDED.aceita_ofertas, lgpd_aceite = EXCLUDED.lgpd_aceite, atualizado_em = now()`;
      return res.json({ ok: true });
    }
    if (rota === 'pedidos') {
      const itens = JSON.stringify(Array.isArray(b.itens) ? b.itens.slice(0, 100) : []);
      await sql`INSERT INTO pedidos (id, cliente_cpf, valor, pagamento, kg, entrega, endereco_entrega, obs, itens, data_entrega) VALUES (${tx(b.id, 40)}, ${cpf}, ${Number(b.valor) || 0}, ${tx(b.pg, 10)}, ${Number(b.kg) || 0}, ${tx(b.m, 10)}, ${tx(b.e, 300)}, ${tx(b.o, 1000)}, ${itens}::jsonb, ${/^\d{4}-\d\d-\d\d$/.test(b.dt || '') ? b.dt : null}) ON CONFLICT (id) DO NOTHING`;
      return res.json({ ok: true });
    }
    if (rota === 'eventos') {
      const dd = b.dados && typeof b.dados === 'object' ? b.dados : {};
      const dt = /^\d{4}-\d\d-\d\d$/.test(dd.data || '') ? dd.data : null;
      if (!dt) return res.status(400).json({ erro: 'data' });
      try {
        await sql`INSERT INTO eventos (cliente_cpf, dados, data_evento) VALUES (${cpf}, ${JSON.stringify(dd).slice(0, 4000)}::jsonb, ${dt}::date)`;
      } catch (e) { if (e.code === '23505') return res.status(409).json({ erro: 'data ocupada' }); throw e; }
      return res.json({ ok: true });
    }
    return res.status(404).end();
  } catch (e) { console.error(e); return res.status(500).json({ erro: 'falha' }); }
};
