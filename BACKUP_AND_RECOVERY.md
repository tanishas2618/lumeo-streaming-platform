\# Lumeo – Database Backup and Recovery



\## 1. Overview



Lumeo uses MongoDB Atlas as its production database.



A manual production database backup was successfully created using MongoDB Database Tools.



\## 2. Backup Details



| Property | Details |

|---|---|

| Database | lumeo |

| Backup date | 30 December 2026 |

| Tool | mongodump 100.20.1 |

| Format | BSON |

| Backup location | `D:\\Netflix\\Lumeo-Backups\\lumeo-20261230-094226` |

| Backup status | Successfully completed |



\## 3. Collections Backed Up



The backup contains 13 collections:



\- Users

\- Profiles

\- Titles

\- Seasons

\- Episodes

\- WatchProgresses

\- Payments

\- Subscriptions

\- Sessions

\- AuditLogs

\- LoginEvents

\- WebhookEvents

\- Feedbacks



BSON files and collection metadata files were verified.



\## 4. Backup Creation



The following MongoDB utility was used:



```powershell

mongodump --uri "<MONGODB\_URI>" --db lumeo --out "<BACKUP\_PATH>"

```



The backup process completed successfully.



\## 5. Recovery Procedure



Recovery should only be tested against a separate database.



Example command for an isolated test database:



```powershell

mongorestore --uri "<TEST\_MONGODB\_URI>" `

&#x20; --nsFrom="lumeo.\*" `

&#x20; --nsTo="lumeo\_restore\_test.\*" `

&#x20; "D:\\Netflix\\Lumeo-Backups\\lumeo-20261230-094226\\lumeo"

```



Before running:

\- Confirm the destination is a separate test database.

\- Confirm the destination is not the production `lumeo` database.

\- Check available storage.

\- Never expose database credentials.



A restore test has not yet been performed.



\## 6. Data Protection



\- Keep backup files private.

\- Store an additional copy in secure external storage.

\- Never commit database backups to GitHub.

\- Do not share database connection strings or credentials.

\- Do not restore test data over production records.

\- Verify backup completion before relying on it for recovery.



\## 7. Current Limitations



\- MongoDB Atlas managed backups are currently inactive.

\- The current backup is a manually created local copy.

\- Automated scheduled backups are not configured.

\- Restore integrity has not yet been tested.



\## 8. Future Improvements



\- Configure automated backups.

\- Maintain encrypted off-device backup copies.

\- Perform periodic isolated restore tests.

\- Document recovery time and recovery point objectives.



\---



\*\*Project:\*\* Lumeo Streaming Platform  

\*\*Technology:\*\* Next.js, Express.js, TypeScript, MongoDB Atlas  

\*\*Document purpose:\*\* Production backup and disaster recovery documentation.

