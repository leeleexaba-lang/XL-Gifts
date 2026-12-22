import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_BANKING_CONFIG, DEFAULT_PUBLIC_CONFIG } from '../data/seedData.ts';
import {
  CHECKOUT_UNAVAILABLE_MESSAGE,
  getCheckoutReadiness,
  isPlaceholderValue,
  isUsableBusinessPhone,
  isUsableEmail,
  isUsableWebsiteUrl,
  readinessAdminMessage,
} from './readiness.ts';

function readyConfig() {
  return {
    ...DEFAULT_PUBLIC_CONFIG,
    legalSellerName: 'Test Proprietor',
    legalEntityType: 'Sole Proprietorship (Unincorporated Trading Identity)',
    physicalAddress: '1 Test Street, Johannesburg, 2000',
    legalServiceAddress: '1 Test Street, Johannesburg, 2000',
    contactEmail: 'owner@example.co.za',
    businessPhone: '011 555 1234',
    websiteUrl: 'https://xl-media-store.onrender.com',
    collectionEnabled: true,
    collectionAddress: '1 Test Street, Johannesburg, 2000',
    collectionLocation: 'Johannesburg Collection Point',
  };
}

function readyBanking() {
  return {
    ...DEFAULT_BANKING_CONFIG,
    bankName: 'Test Bank',
    accountHolder: 'Test Proprietor',
    accountType: 'Cheque',
    accountNumber: '1234567890',
    branchCode: '123456',
    paymentInstructions: 'Use your order number as reference.',
    isConfigured: true,
  };
}

test('seed placeholder settings are never considered ready for live checkout', () => {
  const readiness = getCheckoutReadiness(DEFAULT_PUBLIC_CONFIG, DEFAULT_BANKING_CONFIG);
  assert.equal(readiness.ready, false);
  assert.ok(readiness.issues.includes('Legal seller / proprietor full name'));
  assert.ok(readiness.issues.includes('Valid support email address'));
  assert.ok(readiness.issues.includes('Bank name'));
  assert.ok(readiness.issues.includes('Banking details owner verification'));
  assert.ok(readiness.issues.includes('Collection address'));
});

test('complete seller, contact and verified banking details make checkout ready', () => {
  const readiness = getCheckoutReadiness(readyConfig(), readyBanking());
  assert.equal(readiness.ready, true);
  assert.deepEqual(readiness.issues, []);
  assert.equal(readinessAdminMessage(readiness), 'Checkout is ready for live orders.');
});

test('collection fields are only required while collection is enabled', () => {
  const config = { ...readyConfig(), collectionAddress: '', collectionLocation: '' };
  const blocked = getCheckoutReadiness(config, readyBanking());
  assert.equal(blocked.ready, false);
  assert.ok(blocked.issues.includes('Collection address'));
  assert.ok(blocked.issues.includes('Collection location name'));

  const disabled = getCheckoutReadiness(
    { ...config, collectionEnabled: false },
    readyBanking(),
  );
  assert.equal(disabled.ready, true);
});

test('unverified bank details block checkout while routine contact fields remain valid', () => {
  const banking = { ...readyBanking(), isConfigured: false };
  const readiness = getCheckoutReadiness(readyConfig(), banking);
  assert.equal(readiness.ready, false);
  assert.deepEqual(readiness.issues, ['Banking details owner verification']);
  assert.match(readinessAdminMessage(readiness), /Checkout is temporarily unavailable/);
  assert.match(CHECKOUT_UNAVAILABLE_MESSAGE, /temporarily unavailable/);
});

test('placeholder and malformed contact values are detected', () => {
  for (const value of [
    '',
    '   ',
    '[Configure Contact Email in Admin]',
    '[Insert email]',
    'TBD',
    'To be confirmed',
    'Update before launch',
  ]) {
    assert.equal(isPlaceholderValue(value), true, value);
  }
  assert.equal(isPlaceholderValue('XL Media'), false);
  assert.equal(isUsableEmail('[Configure Contact Email in Admin]'), false);
  assert.equal(isUsableEmail('not-an-email'), false);
  assert.equal(isUsableEmail('owner@example.co.za'), true);
  assert.equal(isUsableBusinessPhone('[Configure Phone]'), false);
  assert.equal(isUsableBusinessPhone('123'), false);
  assert.equal(isUsableBusinessPhone('011 555 1234'), true);
  assert.equal(isUsableWebsiteUrl('http://localhost:3000'), false);
  assert.equal(isUsableWebsiteUrl('https://xl-media-store.onrender.com'), true);
});
