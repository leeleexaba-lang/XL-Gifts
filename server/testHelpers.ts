import type { CatalogueService } from './services/catalogue.ts';

export const TEST_ADMIN_ACTOR = 'owner@xlmedia.co.za';

/**
 * Configures live checkout-readiness details in an isolated test store.
 * Never used against production data.
 */
export async function configureCheckoutReady(catalogue: CatalogueService): Promise<void> {
  await catalogue.saveSettings(
    {
      publicConfig: {
        legalSellerName: 'Test Proprietor',
        tradingName: 'XL Media',
        sellerType: 'sole_proprietor',
        legalEntityType: 'Sole Proprietorship (Unincorporated Trading Identity)',
        physicalAddress: '1 Test Street, Johannesburg, 2000, South Africa',
        legalServiceAddress: '1 Test Street, Johannesburg, 2000, South Africa',
        collectionAddress: '1 Test Street, Johannesburg, 2000, South Africa',
        collectionLocation: 'Johannesburg Test Collection Point',
        collectionInstructions: 'Collect during support hours using your order number.',
        contactEmail: 'owner@xlmedia.co.za',
        businessPhone: '011 555 1234',
        websiteUrl: 'https://xl-media-store.onrender.com',
        supportHours: 'Monday–Friday, 09:00–17:00 SAST',
        supportResponseTime: 'Within 1 business day',
        deliveryPolicySummary:
          'Courier delivery across Johannesburg, Sandton and Greater Gauteng; national delivery by arrangement.',
        deliveryChargesInfo:
          'Standard courier delivery R80; free delivery on orders over R1500; collection is free.',
        orderProcessingInfo:
          'Orders are processed Monday–Friday during support hours and dispatched 2–5 working days after payment verification.',
        popiaInformationOfficerName: 'Test Information Officer',
        popiaInformationOfficerPosition: 'Owner / Information Officer',
        popiaInformationOfficerEmail: 'privacy@xlmedia.co.za',
        popiaInformationOfficerPhone: '011 555 1234',
        popiaInformationOfficerRegistrationStatus:
          'Not yet registered with the Information Regulator — implementation checks pending',
        privacyContact: 'privacy@xlmedia.co.za',
        privacyRequestMethod:
          'Email privacy@xlmedia.co.za with your name, contact details and request description.',
        privacyDataCategories:
          'Identity/contact details, order and delivery information, payment verification records and support correspondence.',
        privacyProcessingPurposes:
          'Order fulfilment, payment verification, customer support, legal record-keeping and consented marketing.',
        privacyOperators:
          'Hosting, database, email and courier service providers processing information on documented instructions.',
        privacyRetention:
          'Order and tax records retained for the legal retention period; marketing records until unsubscribe; support records only as needed.',
        privacySecurityContact: 'security@xlmedia.co.za',
        securityIncidentEscalation:
          'Notify security@xlmedia.co.za immediately; the Information Officer assesses, contains and reports qualifying incidents to the Information Regulator and affected data subjects as required.',
      },
      bankingConfig: {
        bankName: 'Test Bank',
        accountHolder: 'Test Proprietor',
        accountType: 'Cheque',
        accountNumber: '1234567890',
        branchCode: '123456',
        paymentInstructions: 'Use your order number as your EFT reference.',
        isConfigured: true,
      },
    },
    TEST_ADMIN_ACTOR,
  );
  // Changing bank identity always resets verification; the owner then
  // verifies the new details in a separate save.
  await catalogue.saveSettings(
    { bankingConfig: { isConfigured: true } },
    TEST_ADMIN_ACTOR,
  );
}
