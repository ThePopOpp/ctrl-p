-- AI Design in the product designer (app/api/designer/ai): full-artwork images
-- generated from a customer's prompt, voice note and example images are logged
-- in ai_mockups as kind 'ai_design'. They share the daily allowance with
-- photorealistic mockups (lib/designer/mockup-auth.ts mockupQuota).
alter table ai_mockups drop constraint if exists ai_mockups_kind_check;
alter table ai_mockups add constraint ai_mockups_kind_check
  check (kind in ('customer_mockup', 'product_photo', 'ai_design'));
