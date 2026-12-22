import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_BANKING_CONFIG, DEFAULT_PUBLIC_CONFIG } from '../data/seedData.ts';
import {
  CHECKOUT_UNAVAILABLE_MESSAGE,
  REQUIRED_LEGAL_PAGE_IDS,
  claimsInformationOfficerRegistered,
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
    tradingName: 'XL Media',
    sellerType: 'sole_proprietor' as const,
    legalEntityType: 'Sole Proprietorship (Unincorporated Trading Identity)',
    physicalAddress: '1 Test Street, Johannesburg, 2000',
    legalServiceAddress: '1 Test Street, Johannesburg, 2000',
    contactEmail: 'owner@example.co.za',
    businessPhone: '011 555 1234',
    websiteUrl: 'https://xl-media-store.onrender.com',
    supportHours: 'Monday–Friday, 09:00–17:00 SAST',
    deliveryPolicySummary: 'Courier delivery across Gauteng and South Africa.',
    deliveryChargesInfo: 'Standard courier R80; free delivery over R1500; collection free.',
    orderProcessingInfo:
      'Orders are processed Monday–Friday and dispatched 2–5 working days after verification.',
    collectionEnabled: true,
    collectionAddress: '1 Test Street, Johannesburg, 2000',
    collectionLocation: 'Johannesburg Collection Point',
    collectionInstructions: 'Collect during support hours using your order number.',
    popiaInformationOfficerName: 'Test Information Officer',
    popiaInformationOfficerPosition: 'Owner / Information Officer',
    popiaInformationOfficerEmail: 'privacy@example.co.za',
    popiaInformationOfficerPhone: '011 555 1234',
    popiaInformationOfficerRegistrationStatus:
      'Not yet registered with the Information Regulator — implementation checks pending',
    privacyContact: 'privacy@example.co.za',
    privacyRequestMethod: 'Email privacy@example.co.za with your name and request details.',
    privacyDataCategories: 'Identity and contact details, orders, delivery and payment records.',
    privacyProcessingPurposes:
      'Order fulfilment, payment verification, support, legal record-keeping and consented marketing.',
    privacyOperators: 'Hosting, database, email and courier providers acting on instructions.',
    privacyRetention:
      'Order and tax records retained for the legal period; marketing records until unsubscribe.',
    privacySecurityContact: 'security@example.co.za',
    securityIncidentEscalation:
      'Notify security@example.co.za; the Information Officer assesses and reports qualifying incidents.',
  };
}

function readyLegalPages() {
  const longContent =
    'This editable draft policy template covers the store practices in at least two hundred characters of meaningful policy text for verification. '.repeat(
      3,
    );
  return REQUIRED_LEGAL_PAGE_IDS.map((id) => ({
    id,
    title: `${id} policy`,
    content: longContent,
  }));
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
  assert.ok(readiness.issues.includes('Support hours'));
  assert.ok(readiness.issues.includes('Delivery charges information'));
  assert.ok(readiness.issues.includes('Order processing & dispatch information'));
  assert.ok(readiness.issues.includes('Information Officer name'));
  assert.ok(readiness.issues.includes('Privacy contact'));
  assert.ok(readiness.issues.includes('Bank name'));
  assert.ok(readiness.issues.includes('Banking details owner verification'));
  assert.ok(readiness.issues.includes('Collection address'));
});

test('complete seller, operational, POPIA, legal-page and verified banking details make checkout ready', () => {
  const readiness = getCheckoutReadiness(readyConfig(), readyBanking(), readyLegalPages());
  assert.equal(readiness.ready, true, readiness.issues.join(', '));
  assert.deepEqual(readiness.issues, []);
  assert.equal(readinessAdminMessage(readiness), 'Checkout is ready for live orders.');
});

test('collection fields are only required while collection is enabled', () => {
  const config = {
    ...readyConfig(),
    collectionAddress: '',
    collectionLocation: '',
    collectionInstructions: '',
  };
  const blocked = getCheckoutReadiness(config, readyBanking());
  assert.equal(blocked.ready, false);
  assert.ok(blocked.issues.includes('Collection address'));
  assert.ok(blocked.issues.includes('Collection location name'));
  assert.ok(blocked.issues.includes('Collection instructions'));

  const disabled = getCheckoutReadiness(
    { ...config, collectionEnabled: false },
    readyBanking(),
    readyLegalPages(),
  );
  assert.equal(disabled.ready, true, disabled.issues.join(', '));
});

test('unverified bank details block checkout while routine contact fields remain valid', () => {
  const banking = { ...readyBanking(), isConfigured: false };
  const readiness = getCheckoutReadiness(readyConfig(), banking, readyLegalPages());
  assert.equal(readiness.ready, false);
  assert.deepEqual(readiness.issues, ['Banking details owner verification']);
  assert.match(readinessAdminMessage(readiness), /Checkout is temporarily unavailable/);
  assert.match(CHECKOUT_UNAVAILABLE_MESSAGE, /temporarily unavailable/);
});

test('seller type rules allow individuals without CIPC and require trading name/registration only where applicable', () => {
  const individual = {
    ...readyConfig(),
    sellerType: 'individual' as const,
    tradingName: '',
    registrationNumber: '',
  };
  const individualReadiness = getCheckoutReadiness(
    individual,
    readyBanking(),
    readyLegalPages(),
  );
  assert.equal(individualReadiness.ready, true, individualReadiness.issues.join(', '));

  const missingTradingName = getCheckoutReadiness(
    { ...readyConfig(), sellerType: 'sole_proprietor', tradingName: '' },
    readyBanking(),
    readyLegalPages(),
  );
  assert.ok(missingTradingName.issues.includes('Trading name'));

  const registeredMissingNumber = getCheckoutReadiness(
    { ...readyConfig(), sellerType: 'registered_entity', registrationNumber: '' },
    readyBanking(),
    readyLegalPages(),
  );
  assert.ok(registeredMissingNumber.issues.includes('Registered entity registration number'));

  const registered = getCheckoutReadiness(
    {
      ...readyConfig(),
      sellerType: 'registered_entity',
      registrationNumber: '2026/123456/07',
    },
    readyBanking(),
    readyLegalPages(),
  );
  assert.equal(registered.ready, true, registered.issues.join(', '));
});

test('Information Officer registration claims require owner-confirmed reference details', () => {
  assert.equal(claimsInformationOfficerRegistered('Registered with the Information Regulator'), true);
  assert.equal(
    claimsInformationOfficerRegistered('Not yet registered — application pending'),
    false,
  );
  assert.equal(claimsInformationOfficerRegistered('Registration pending'), false);

  const claimedWithoutReference = getCheckoutReadiness(
    {
      ...readyConfig(),
      popiaInformationOfficerRegistrationStatus: 'Registered with the Information Regulator',
    },
    readyBanking(),
    readyLegalPages(),
  );
  assert.equal(claimedWithoutReference.ready, false);
  assert.ok(
    claimedWithoutReference.issues.includes('Information Officer registration confirmation reference'),
  );

  const claimedWithReference = getCheckoutReadiness(
    {
      ...readyConfig(),
      popiaInformationOfficerRegistrationStatus: 'Registered with the Information Regulator',
      popiaInformationOfficerRegistrationReference: 'IO-2026-0001',
    },
    readyBanking(),
    readyLegalPages(),
  );
  assert.equal(claimedWithReference.ready, true, claimedWithReference.issues.join(', '));
});

test('required legal pages are validated when supplied and placeholders or short drafts block checkout', () => {
  const missingPages = readyLegalPages().filter((page) => page.id !== 'complaints');
  const missingReadiness = getCheckoutReadiness(
    readyConfig(),
    readyBanking(),
    missingPages,
  );
  assert.ok(missingReadiness.issues.includes('Customer Complaints page'));

  const stubPages = readyLegalPages().map((page) =>
    page.id === 'eft-payment' ? { ...page, content: 'Draft only' } : page,
  );
  const stubReadiness = getCheckoutReadiness(readyConfig(), readyBanking(), stubPages);
  assert.ok(stubReadiness.issues.includes('EFT & Payment page'));
});

test('incomplete operational, privacy and security fields block checkout', () => {
  const readiness = getCheckoutReadiness(
    {
      ...readyConfig(),
      privacyRetention: '[Configure retention]',
      securityIncidentEscalation: '',
      orderProcessingInfo: '',
    },
    readyBanking(),
    readyLegalPages(),
  );
  assert.equal(readiness.ready, false);
  assert.ok(readiness.issues.includes('Data retention periods'));
  assert.ok(readiness.issues.includes('Security incident escalation procedure'));
  assert.ok(readiness.issues.includes('Order processing & dispatch information'));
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
