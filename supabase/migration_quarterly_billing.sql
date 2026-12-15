-- Adiciona o ciclo trimestral ('quarterly') ao enum billing_type no Supabase
ALTER TYPE billing_type ADD VALUE IF NOT EXISTS 'quarterly';
