// `npm run seed` => wipe and re-seed the database.
// The safety check runs BEFORE any database is opened: a remote database (DATABASE_URL set)
// is only wiped when you add --force.
if (process.env.DATABASE_URL && !process.argv.includes('--force')) {
  console.error('DATABASE_URL is set, so this would WIPE that database. Run again with --force if you really mean it.');
  process.exit(1);
}
const { seed } = await import('./seed.js');
const { closeDb } = await import('./db.js');
await seed({ reset: true });
console.log('Seeded. Demo logins (password: demo1234): seller@demo.com, buyer1@demo.com, buyer2@demo.com');
await closeDb();
process.exit(0);
