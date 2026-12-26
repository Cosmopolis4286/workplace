import type { CreateNotificationDto } from './dto/create-notification.dto';

/**
 * Contrato público de NotificationsService para otros dominios que solo
 * necesitan avisar a un usuario (p. ej. money/usage-credits). Expone
 * solo los avisos que otros dominios necesitan.
 */
export interface NotificationsFacade {
  createForUser(
    userId: string,
    dto: CreateNotificationDto,
    options?: { telegram?: boolean }
  ): Promise<unknown>;
  notifyDepositReviewed(
    userId: string,
    amount: number,
    approved: boolean,
    rejectionReason?: string | null
  ): Promise<unknown>;
  notifyPlanApproved(
    userId: string,
    planName: string,
    endAt?: Date | null
  ): Promise<unknown>;
  notifyPlanRejected(
    userId: string,
    planName: string,
    reason?: string | null
  ): Promise<unknown>;
  notifyPlanAssigned(
    userId: string,
    planName: string,
    endAt?: Date | null
  ): Promise<unknown>;
  notifyAdminsPendingReview(label: string, link: string): Promise<unknown>;
  notifyGroupBuyingPledge(
    organizerId: string,
    title: string,
    quantity: number,
    withdrawn: boolean
  ): Promise<unknown>;
  notifyGroupBuyingClosed(
    commerceId: string,
    title: string,
    unitPrice: number | null,
    quantity: number
  ): Promise<unknown>;
  notifyGroupBuyingCancelled(
    commerceId: string,
    title: string
  ): Promise<unknown>;
  notifyGroupBuyingAccessDecision(
    commerceId: string,
    granted: boolean,
    level: string,
    reason?: string | null
  ): Promise<unknown>;
  notifyKycReviewed(
    userId: string,
    approved: boolean,
    rejectionReason?: string | null
  ): Promise<unknown>;
}

export const NOTIFICATIONS_FACADE = Symbol('NOTIFICATIONS_FACADE');
