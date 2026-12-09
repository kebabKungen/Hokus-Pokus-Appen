-- =============================================================================
-- Nya enum-värden (egen migration: ett nytt värde kan inte användas i samma
-- transaktion som det läggs till i).
--   review       – "Repetera fel": frågor där senaste svaret var fel.
--   ai_practice  – AI-övning med användarens egna AI-genererade uppgifter.
--   AI_GENERATED – uppgift som en AI skrivit med användarens egen nyckel.
--   ai_generated – facit som AI:n skrev (aldrig officiellt).
-- =============================================================================

alter type public.session_mode add value if not exists 'review';
alter type public.session_mode add value if not exists 'ai_practice';
alter type public.provenance add value if not exists 'AI_GENERATED';
alter type public.answer_key_source add value if not exists 'ai_generated';
