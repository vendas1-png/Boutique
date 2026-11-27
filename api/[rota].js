const { neon } = require('@neondatabase/serverless');
const crypto = require('crypto');
const sql = neon(process.env.DATABASE_URL);
let pronto;
function init() {
  pronto = pronto || (async () => {
    await sql`CREATE TABLE IF NOT EXISTS clientes (cpf text PRIMARY KEY, nome text NOT NULL, telefone text, endereco text, aceita_ofertas boolean DEFAULT false, lgpd_aceite text, criado_em timestamptz DEFAULT now(), atualizado_em timestamptz DEFAULT now())`;
    await sql`CREATE TABLE IF NOT EXISTS pedidos (id text PRIMARY KEY, cliente_cpf text, valor numeric, pagamento text, kg numeric, entrega text, endereco_entrega text, obs text, itens jsonb, criado_em timestamptz DEFAULT now())`;
    await sql`CREATE TABLE IF NOT EXISTS eventos (id serial PRIMARY KEY, cliente_cpf text, dados jsonb, criado_em timestamptz DEFAULT now())`;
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
      const pedidos = await sql`SELECT p.*, c.nome, c.telefone FROM pedidos p LEFT JOIN clientes c ON c.cpf = p.cliente_cpf ORDER BY p.criado_em DESC LIMIT 2000`;
      const eventos = await sql`SELECT e.*, c.nome, c.telefone FROM eventos e LEFT JOIN clientes c ON c.cpf = e.cliente_cpf ORDER BY e.criado_em DESC LIMIT 2000`;
      return res.json({ clientes, pedidos, eventos });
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
      await sql`INSERT INTO pedidos (id, cliente_cpf, valor, pagamento, kg, entrega, endereco_entrega, obs, itens) VALUES (${tx(b.id, 40)}, ${cpf}, ${Number(b.valor) || 0}, ${tx(b.pg, 10)}, ${Number(b.kg) || 0}, ${tx(b.m, 10)}, ${tx(b.e, 300)}, ${tx(b.o, 1000)}, ${itens}::jsonb) ON CONFLICT (id) DO NOTHING`;
      return res.json({ ok: true });
    }
    if (rota === 'eventos') {
      const d = JSON.stringify(b.dados && typeof b.dados === 'object' ? b.dados : {}).slice(0, 4000);
      await sql`INSERT INTO eventos (cliente_cpf, dados) VALUES (${cpf}, ${d}::jsonb)`;
      return res.json({ ok: true });
    }
    return res.status(404).end();
  } catch (e) { console.error(e); return res.status(500).json({ erro: 'falha' }); }
};
