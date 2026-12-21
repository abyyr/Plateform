export interface PaymentProvider {
  confirm(reference: string): Promise<{ succeeded: boolean; providerReference: string }>;
  refund(reference: string, amount: number): Promise<{ refunded: boolean; providerReference: string }>;
}

export class SimulatedPaymentProvider implements PaymentProvider {
  async confirm(reference: string) {
    return { succeeded: true, providerReference: `sim-${reference}` };
  }

  async refund(reference: string, amount: number) {
    void amount;
    return { refunded: true, providerReference: `refund-${reference}` };
  }
}
