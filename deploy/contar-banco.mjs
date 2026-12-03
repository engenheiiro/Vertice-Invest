// Conta documentos por coleção no banco que o app usa (o da URI; sem nome na URI, o Mongoose usa "test").
// Só lê. Uso: node contar-banco.mjs <URI>   → imprime JSON { db, colecoes: { nome: contagem } }
/* global process, console -- roda no Node da máquina, fora das pastas que o eslint.config declara como Node */
import { createRequire } from 'node:module';

const require = createRequire('/opt/vertice/app/server/package.json');
const mongoose = require('mongoose');

const uri = process.argv[2];
if (!uri) {
  console.error('Uso: node contar-banco.mjs <URI>');
  process.exit(2);
}
const conn = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 30000 }).asPromise();
const colecoes = {};
for (const { name, type } of await conn.db.listCollections().toArray()) {
  if (type === 'view' || name.startsWith('system.')) continue;
  colecoes[name] = await conn.db.collection(name).countDocuments();
}
console.log(JSON.stringify({ db: conn.db.databaseName, colecoes }));
await conn.close();
