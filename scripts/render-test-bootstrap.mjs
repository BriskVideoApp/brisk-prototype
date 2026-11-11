import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Rendering only: no network, credentials, writes or database connection.
export function renderTestBootstrap() {
  const template = JSON.parse(readFileSync(new URL('../supabase/tests/fixtures/first-slice-template.json', import.meta.url), 'utf8'));
  const source = readFileSync(new URL('../supabase/setup/chopchop-test-bootstrap.sql', import.meta.url), 'utf8');
  const literal = `'${JSON.stringify(template).replaceAll("'", "''")}'::jsonb`;
  if (source.split('__BRIEF_TEMPLATE_JSON__').length !== 2) throw new Error('Expected exactly one template marker');
  return source.replace('__BRIEF_TEMPLATE_JSON__', () => literal);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.stdout.write(renderTestBootstrap());
