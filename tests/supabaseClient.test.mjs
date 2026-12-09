import test from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import {
  getSupabaseDiagnostics,
  normalizeSupabaseKey,
  normalizeSupabaseUrl,
} from '../src/lib/supabaseClient.js'

test('normalizeSupabaseUrl strips accidental service paths, trailing slashes, quotes, and whitespace', () => {
  assert.equal(
    normalizeSupabaseUrl('https://example-project.supabase.co'),
    'https://example-project.supabase.co'
  )
  assert.equal(
    normalizeSupabaseUrl('https://example-project.supabase.co/rest/v1'),
    'https://example-project.supabase.co'
  )
  assert.equal(
    normalizeSupabaseUrl('https://example-project.supabase.co/rest/v1/'),
    'https://example-project.supabase.co'
  )
  assert.equal(
    normalizeSupabaseUrl('https://example-project.supabase.co/auth/v1'),
    'https://example-project.supabase.co'
  )
  assert.equal(
    normalizeSupabaseUrl('  "https://example-project.supabase.co/rest/v1"  '),
    'https://example-project.supabase.co'
  )
  assert.equal(
    normalizeSupabaseUrl('http://127.0.0.1:54321/rest/v1'),
    'http://127.0.0.1:54321'
  )
  assert.equal(normalizeSupabaseUrl('   '), '')
  assert.equal(normalizeSupabaseUrl(undefined), '')
})

test('normalizeSupabaseKey trims accidental whitespace and wrapping quotes', () => {
  assert.equal(normalizeSupabaseKey('  "sb_publishable_test_key"  '), 'sb_publishable_test_key')
  assert.equal(normalizeSupabaseKey(null), '')
})

test('createClient builds /auth/v1 and /rest/v1 without /rest/v1/auth/v1 duplication after normalization', () => {
  const client = createClient(
    normalizeSupabaseUrl('https://example-project.supabase.co/rest/v1'),
    normalizeSupabaseKey('sb_publishable_test_key')
  )

  assert.equal(client.authUrl.href, 'https://example-project.supabase.co/auth/v1')
  assert.equal(client.rest.url, 'https://example-project.supabase.co/rest/v1')
})

test('getSupabaseDiagnostics reports URL existence and hostname without secrets', () => {
  assert.deepEqual(getSupabaseDiagnostics('https://example-project.supabase.co'), {
    hasUrl: true,
    hostname: 'example-project.supabase.co',
  })
  assert.deepEqual(getSupabaseDiagnostics(''), {
    hasUrl: false,
    hostname: null,
  })
  assert.deepEqual(getSupabaseDiagnostics('not-a-valid-url'), {
    hasUrl: true,
    hostname: null,
  })
})
