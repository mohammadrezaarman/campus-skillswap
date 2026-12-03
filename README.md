# Campus SkillSwap

CME 3401 Database Management Systems Dönem Projesi.

---

## 1. Gereksinimler

Projeyi çalıştırmadan önce bilgisayarınızda **Docker Desktop** kurulu ve çalışır durumda olmalıdır:

* **Docker Desktop:** [docker.com](https://www.docker.com/products/docker-desktop/) *(Komutları çalıştırmadan önce uygulamayı açıp hazır olmasını bekleyin.)*

---

## 2. Kurulum Adımları

### Adım 1: `.env` Dosyasını Oluşturun
Proje ana klasöründeki `.env.example` şablonundan kendi `.env` dosyanızı oluşturun:

* **Windows (PowerShell):**
  ```powershell
  Copy-Item .env.example .env
  ```
* **macOS / Linux:**
  ```bash
  cp .env.example .env
  ```

> **Dikkat:** Dosyanın adının tam olarak `.env` olduğundan (sonunda `.txt` olmadığından) emin olun. Aksi halde Docker ortam değişkenlerini okuyamaz ve hata verir.

### Adım 2: Veritabanını Ayağa Kaldırın
Proje ana klasöründeyken şu komutu çalıştırın:

```bash
docker compose up -d
```

İlk çalıştırmada PostgreSQL otomatik olarak `db/init/` klasöründeki `.sql` dosyalarını alfabetik sırayla çalıştırıp başlangıç tablolarını ve örnek verileri oluşturur.

---

## 3. Doğru Kuruldu mu? (Test Adımları)

### Test 1: Konteyner Kontrolü
Terminalde şu komutu çalıştırın:

```bash
docker compose ps
```

Listede `skillswap_db` (`healthy`) ve `skillswap_adminer` servislerinin `Up` durumunda olduğunu görmelisiniz.

### Test 2: Tarayıcıdan Veritabanına Bağlanma
1. Tarayıcıda **[http://localhost:8080](http://localhost:8080)** adresine gidin.
2. `.env` dosyasındaki bilgilerle giriş yapın:
   * **System:** `PostgreSQL`
   * **Server:** `db`
   * **Username:** `skillswap_user`
   * **Password:** `change_this_password`
   * **Database:** `campus_skillswap`
3. Giriş yaptıktan sonra sol menüde `institutions` tablosuna tıklayıp **Select data** dediğinizde `Dokuz Eylül University` kaydını görüyorsanız kurulum eksiksiz tamamlanmıştır.

---

## 4. Sık Kullanılan Docker Komutları

* **Sistemi durdurmak için (veriler silinmez):**
  ```bash
  docker compose down
  ```
* **Veritabanını sıfırlayıp `db/init/` içindeki SQL'leri baştan çalıştırmak için:**
  ```bash
  docker compose down -v
  docker compose up -d
  ```
* **Hata ayıklama için veritabanı loglarını izlemek:**
  ```bash
  docker compose logs -f db
  ```

---

## 5. Proje Klasör Yapısı

```text
campus-skillswap/
├── docs/               # Dönem projesi raporları, ER diyagramları, karar notları
├── db/
│   ├── init/           # PostgreSQL ilk açılışta otomatik çalışan SQL script'leri
│   └── queries/        # Test ve raporlama SQL sorguları
├── backend/            # Backend API (eklenecek)
├── frontend/           # Frontend arayüzü (eklenecek)
├── docker-compose.yml  # PostgreSQL + Adminer servis tanımları
└── .env.example        # Ortam değişkenleri şablonu
```

deneme
