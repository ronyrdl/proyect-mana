import { createReportsService } from "../features/reports/services/reportsService.mjs";
import { createAuthService } from "../features/auth/services/authService.mjs";
import { createCashService } from "../features/cash/services/cashService.mjs";
import { createOrdersService } from "../features/orders/services/ordersService.mjs";
import { createCatalogService } from "../features/catalog/services/catalogService.mjs";
import { createBrandingService } from "../features/branding/services/brandingService.mjs";
import { createAuditService } from "../features/audit/services/auditService.mjs";
import { createPromotionsService } from "../features/promotions/services/promotionsService.mjs";
import { createRestaurantsService } from "../features/restaurants/services/restaurantsService.mjs";

export function createServices(http) {
    return {
        reports: createReportsService(http),
        auth: createAuthService(http),
        cash: createCashService(http),
        orders: createOrdersService(http),
        catalog: createCatalogService(http),
        branding: createBrandingService(http),
        audit: createAuditService(http),
        promotions: createPromotionsService(http),
        restaurants: createRestaurantsService(http),
    };
}
