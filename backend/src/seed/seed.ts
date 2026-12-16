import dataSource from '../database/data-source';
import { seedDemoData, seedReportingChain } from './seed-demo-data';
import { seedDemoTickets } from './seed-demo-tickets';
import { seedExtraOrganizations } from './seed-extra-organizations';

async function run(): Promise<void> {
  const password = process.env.SEED_PASSWORD ?? '';
  if (password.length < 8) {
    throw new Error('Set SEED_PASSWORD (at least 8 characters) in .env before seeding');
  }
  const rounds = Number(process.env.BCRYPT_ROUNDS || 12);

  await dataSource.initialize();
  try {
    const result = await seedDemoData(dataSource, password, rounds);
    if (result.seeded) {
      console.log('Seeded demo data. Logins (password = SEED_PASSWORD):');
      result.logins.forEach((email) => console.log(`  ${email}`));
    } else {
      console.log('Demo data already seeded');
    }
    const extra = await seedExtraOrganizations(dataSource, password, rounds);
    console.log(extra.length > 0 ? `Added organizations: ${extra.join(', ')}` : 'Extra organizations already present');
    await seedReportingChain(dataSource);
    const tickets = await seedDemoTickets(dataSource);
    console.log(tickets > 0 ? `Added ${tickets} demo tickets` : 'Tickets already present, demo tickets skipped');
  } finally {
    await dataSource.destroy();
  }
}

run().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});


