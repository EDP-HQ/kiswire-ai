# Struktur modul OpenJarvis

OpenJarvis ialah tempat modul Python untuk penemuan sumber, kutipan data dan penyediaan Knowledge. NestJS mengesahkan akses kilang dan bahagian, menyimpan workflow, dan mengendalikan akses SQL serta penulisan ke `JARVIS_DB`.

## Rintis kutipan KSB

Pentadbir IT global boleh menjalankan kutipan di **Collection Requests**. Tetapkan `DB1_COLLECTION_USER` dan `DB1_COLLECTION_PASS` dalam persekitaran NestJS untuk akaun SQL khusus. Beri akaun itu akses baca metadata yang diluluskan dan tiada kebenaran menulis. **Table Catalog** menggunakan `DB1_DATABASE` (`master` secara lalai) untuk mengesan pangkalan data SQL Server yang boleh dilihat oleh akaun itu. Log masuk kilang menggunakan `LOGIN_DATABASE`. Sambungan menggunakan `KSB_SERVER` dan `KSB_PORT`. NestJS menolak akaun `sa`, akaun log masuk KSB yang sedia ada dan beberapa peranan SQL berkeistimewaan tinggi.

Python meminta jumlah jadual dan view yang boleh dilihat melalui NestJS, kemudian menghantar jumlah itu kepada Ollama untuk diringkaskan. NestJS merekodkan pengguna, masa mula dan tamat, tempoh, percubaan arahan SQL, panggilan perkhidmatan, bilangan fail dan ringkasan dalam `dbo.audit_log` pada pangkalan data pusat. Panggilan yang dikira ialah NestJS ke OpenJarvis, panggilan balik kutipan dan ringkasan, serta OpenJarvis ke Ollama. Kutipan ini tidak mencipta fail.

| Pakej | Tanggungjawab |
| --- | --- |
| `discovery/` | Katalogkan sumber yang diluluskan. Rekodkan pangkalan data, skema, jadual, view, API ERP/MES atau lokasi fail yang boleh digunakan oleh workflow. |
| `collectors/` | Kutip rekod daripada sumber yang dikonfigurasi. Gunakan NestJS untuk bacaan SQL kilang. Simpan rujukan sumber, skop kilang dan bahagian bersama hasil kutipan. |
| `learning/` | Tukar data yang dikutip, chat dan maklum balas terpilih kepada draf Knowledge atau entri glosari. Simpan bukti sumber untuk semakan. |
| `scheduler/` | Jalankan workflow berkala untuk kutipan, laporan dan susulan Tracker. Catat hasil setiap run dan gunakan ID run untuk mengendalikan cubaan semula. |

## Aliran workflow yang dirancang

1. **Kenal pasti sumber.** Gunakan `discovery/` untuk menyenaraikan skema dan sumber bagi setiap satu daripada lima server kilang. Kaitkan setiap sumber dengan kilang dan bahagian yang disahkan dalam JARVIS. Simpan konfigurasi mengikut sumber.
2. **Kutip rekod secara baca sahaja.** `collectors/` menggunakan sumber yang dipilih oleh workflow. Untuk SQL, NestJS menjalankan pertanyaan yang dibenarkan dengan parameter dan akaun baca sahaja. Pulangkan rekod dan rujukan asal kepada OpenJarvis.
3. **Sediakan draf.** `learning/` menyediakan topik, kandungan, kata kunci dan rujukan asal. Jadual sedia ada `dbo.ai_knowledge_notes` boleh menyimpan draf mengikut kilang dan bahagian. Ia menyokong rujukan kepada submission dan agent run apabila rekod tersebut wujud dan sepadan dengan skop.
4. **Simpan dan semak melalui NestJS.** Kekalkan status `draft` sehingga workflow semakan memprosesnya. Skema semasa sudah menyimpan status serta siapa yang meluluskan. Endpoint servis untuk kutipan dan kitaran kelulusan Knowledge masih perlu dibina.
5. **Jalankan mengikut jadual.** `scheduler/` memanggil workflow untuk sumber dan skop yang dikonfigurasi, kemudian merekod hasilnya. Cubaan semula bagi run yang sama perlu mengekalkan rujukan run supaya draf tidak berganda.

Aliran kutipan ini berasingan daripada permintaan untuk mengubah rekod kilang, yang menggunakan proses kelulusan SQL di NestJS.

## Kod sedia ada

- [api_client.py](api_client.py) ialah tempat panggilan OpenJarvis ke NestJS. Ia sudah menyokong semakan sesi dan bacaan definisi workflow.
- [Workflow NestJS](../api/src/workflows/workflows.controller.ts) mengurus versi workflow. Agen menggunakan versi yang telah diterbitkan.
- [Skema JARVIS_DB](../../db/jarvis_db.sql) mentakrifkan skop kilang dan bahagian, rekod Knowledge dan audit.
- [Admin data API](../api/src/admin/README.md) menyediakan capaian pentadbiran kepada `ai_knowledge_notes` untuk pentadbir IT global. Integrasi kutipan terjadual memerlukan endpoint servis dengan skop tersendiri.
- [Permintaan perubahan SQL](../api/src/sql-requests/README.md) mendokumenkan proses kelulusan untuk perubahan rekod kilang.

Collector rintis KSB berada di `collectors/db1.py`. Penyambung sumber lain dan kerja berjadual masih dalam perancangan.

### Pratonton jadual dan view DB1

Dalam **IT Collection Requests**, tapis dan pilih jadual atau view yang kelihatan kepada akaun DB1. **Preview and summarize** membaca sehingga lima baris dan 12 lajur skalar dengan nilai teks dipendekkan kepada 160 aksara. Susunan baris bergantung pada SQL Server.

Akaun DB1 memerlukan kebenaran `SELECT` pada view yang diluluskan atau lajur tertentu. Beri akses hanya kepada data yang boleh dilihat pentadbir IT global. Contoh untuk satu lajur yang telah diluluskan, dijalankan oleh DBA pada pangkalan data DB1.

```sql
GRANT SELECT ON OBJECT::dbo.ApprovedSource (ApprovedColumn) TO [jarvis_db1_reader];
```

Pratonton baris dipulangkan kepada pelayar untuk run semasa. Ollama menerima nama objek, bilangan baris, dan bilangan nilai bukan NULL bagi setiap lajur. Sejarah transaksi menyimpan objek, saiz sampel, dan ringkasan. Run kiraan metadata sedia ada masih tersedia.

### Permohonan akses lajur DB1

Pilih objek dalam **IT Collection Requests** dan buka **Request read-only column access**. Pilih lajur yang diperlukan dan tambah sebab jika perlu. Dalam **Transaction history**, pentadbir IT global boleh meluluskan atau menolak permohonan itu. Setiap perubahan menyimpan lajur, pelaku dan masa dalam log audit pusat.

Selepas kelulusan, DBA memberi akaun DB1 kebenaran `SELECT` pada lajur yang diluluskan. Pilih **Verify SQL access** untuk menyemak kebenaran sebenar. Status menjadi **Verified** apabila semua lajur yang diminta boleh dibaca. Hub menggunakan sambungan DB1 sedia ada untuk pemeriksaan kebenaran.
