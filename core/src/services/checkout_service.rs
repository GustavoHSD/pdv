use crate::models::{Sale, SaleItem, SyncStatus};
use crate::repositories::SaleRepository;
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SaleItemInput {
    pub product_id: Option<String>,
    pub custom_name: Option<String>,
    pub quantity: i64,
    pub unit_price: i64, // In cents
}

pub struct CheckoutService {
    sale_repo: Arc<dyn SaleRepository>,
}

impl CheckoutService {
    pub fn new(sale_repo: Arc<dyn SaleRepository>) -> Self {
        Self { sale_repo }
    }

    pub async fn process_sale(&self, items_input: &[SaleItemInput], payment_method: Option<String>, discount_cents: i64) -> Result<Sale, String> {
        if items_input.is_empty() {
            return Err("Cart is empty".to_string());
        }

        let sale_id = Uuid::new_v4().to_string();
        let mut subtotal_amount: i64 = 0;
        let mut sale_items = Vec::new();

        for item_input in items_input {
            if item_input.quantity <= 0 {
                return Err("Quantity must be greater than zero".to_string());
            }
            if item_input.unit_price < 0 {
                return Err("Price cannot be negative".to_string());
            }

            let subtotal = item_input.quantity * item_input.unit_price;
            subtotal_amount += subtotal;

            let sale_item = SaleItem {
                id: Uuid::new_v4().to_string(),
                sale_id: sale_id.clone(),
                product_id: item_input.product_id.clone(),
                custom_name: item_input.custom_name.clone(),
                quantity: item_input.quantity,
                unit_price: item_input.unit_price,
                subtotal,
            };
            sale_items.push(sale_item);
        }

        let final_amount = (subtotal_amount - discount_cents).max(0);

        let sale = Sale {
            id: sale_id,
            total_amount: final_amount,
            sync_status: SyncStatus::Pending,
            payment_method,
            discount_cents,
            created_at: None, // Will be set by database default or we can leave it empty
        };

        self.sale_repo
            .create_sale(&sale, &sale_items)
            .await
            .map_err(|e| format!("Database transaction failed: {}", e))?;

        Ok(sale)
    }
}
