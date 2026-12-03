INSERT INTO institutions (name, institution_type, email_domain)
VALUES ('Dokuz Eylül University', 'University', 'ogr.deu.edu.tr')
ON CONFLICT (email_domain) DO NOTHING;
