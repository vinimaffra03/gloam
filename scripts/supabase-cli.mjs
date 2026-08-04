#!/usr/bin/env node
import { runSupabase } from './supabase-env.mjs';

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error('Usage: node scripts/supabase-cli.mjs <status|start|stop|db reset ...>');
  process.exitCode = 2;
} else {
  try {
    runSupabase(args);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
