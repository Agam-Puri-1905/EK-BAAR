/**
 * Seed demo data for Ek Baar (Step 10 / demo testing).
 * Implementation will be added after core backend libraries and API are built.
 */
export async function main(): Promise<void> {
  console.log('seed-demo: stub (to be implemented in later build step)');
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
