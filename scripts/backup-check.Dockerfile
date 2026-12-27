# The backup-check service (docker-compose.prod.yml): the live server's PostgreSQL, to restore a dump into, and an SMB
# client, to put the second copy on the organization's NAS. The scripts are mounted, not built in.
FROM postgres:15-alpine
RUN apk add --no-cache samba-client
