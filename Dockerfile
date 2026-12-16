FROM node:24-alpine AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM eclipse-temurin:25-jdk AS build
WORKDIR /app
COPY .mvn .mvn
COPY mvnw pom.xml ./
COPY src/main src/main
COPY --from=web /web/dist/ src/main/resources/static/
RUN ./mvnw -B -Dmaven.test.skip=true package

FROM eclipse-temurin:25-jre AS java-runtime

FROM postgres:18-bookworm AS fly
RUN apt-get update \
    && apt-get install -y --no-install-recommends age ca-certificates curl rclone tini \
    && rm -rf /var/lib/apt/lists/*
COPY --from=java-runtime /opt/java/openjdk /opt/java/openjdk
WORKDIR /app
COPY --from=build /app/target/budgeting-*.jar app.jar
COPY --chmod=755 scripts/backup.sh scripts/restore.sh deploy/fly/*.sh /app/
ENV PGDATA=/data/postgres \
    POSTGRES_DB=budgeting \
    POSTGRES_USER=budgeting \
    DATABASE_URL=jdbc:postgresql://127.0.0.1:5432/budgeting \
    COOKIE_SECURE=true \
    JAVA_TOOL_OPTIONS="-XX:ActiveProcessorCount=1 -XX:MaxRAMPercentage=25"
EXPOSE 8080
STOPSIGNAL SIGTERM
ENTRYPOINT ["/usr/bin/tini", "-g", "--", "/app/start.sh"]
CMD []

FROM java-runtime AS app
WORKDIR /app
COPY --from=build /app/target/budgeting-*.jar app.jar
USER 10001
EXPOSE 8080
ENTRYPOINT ["java","-jar","/app/app.jar"]
