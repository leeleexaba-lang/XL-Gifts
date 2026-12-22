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
        legalEntityType: 'Sole Proprietorship (Unincorporated Trading Identity)',
        physicalAddress: '1 Test Street, Johannesburg, 2000, South Africa',
        legalServiceAddress: '1 Test Street, Johannesburg, 2000, South Africa',
        collectionAddress: '1 Test Street, Johannesburg, 2000, South Africa',
        collectionLocation: 'Johannesburg Test Collection Point',
        contactEmail: 'owner@xlmedia.co.za',
        businessPhone: '011 555 1234',
        websiteUrl: 'https://xl-media-store.onrender.com',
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
