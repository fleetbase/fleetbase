// docker-bake.hcl
variable "REGISTRY" { default = "" }
variable "VERSION" { default = "latest" }
variable "CACHE" { default = "" }
variable "GCP" { default = false }
variable "GITHUB_AUTH_KEY" { default = "" }
// For an image that ships its extensions: "true" fetches their ready-built console files in the API image
// (docker/Dockerfile, REGISTRY_FETCH_ENGINES). REGISTRY_SERVICE_URL names another registry than the default.
variable "REGISTRY_FETCH_ENGINES" { default = "false" }
variable "REGISTRY_SERVICE_URL" { default = "" }
// The registry token an image needs when api/extensions requires private or paid extensions (an instance
// token, or a personal token with the install scope), in the REGISTRY_TOKEN environment variable. It reaches the build as the secret `registry_token`
// (never as a build argument); this variable only tells whether there is one to pass.
variable "REGISTRY_TOKEN" { default = "" }

group "default" {
  targets = ["app", "app-httpd"]
}

group "release" {
  targets = ["fleetbase-console", "fleetbase-console-builder", "fleetbase-api", "fleetbase-socket"]
}

target "app" {
  name = "app-${tgt}"

  // use matrix strategy to build several targets at once
  matrix = {
    tgt = ["app", "scheduler", "events"]
  }
  context = "./"
  // set the target from matrix
  target     = tgt
  dockerfile = "docker/Dockerfile"
  platforms  = ["linux/amd64"]

  # Generate tags for both the canonical name (${tgt})
  # and an alias (api) *only when tgt == "app"*
  tags = notequal("", REGISTRY) ? concat(
    # normal tags for tgt (app/scheduler/events)
    formatlist(
      GCP ? "${REGISTRY}/${tgt}:%s" : "${REGISTRY}:${tgt}-%s",
      compact(["latest", VERSION])
    ),
    # alias tags for api (only if this is the "app" variant)
    tgt == "app" ? formatlist(
      GCP ? "${REGISTRY}/api:%s" : "${REGISTRY}:api-%s",
      compact(["latest", VERSION])
    ) : []
  ) : []

  args = {
    GITHUB_AUTH_KEY        = "${GITHUB_AUTH_KEY}"
    REGISTRY_FETCH_ENGINES = "${REGISTRY_FETCH_ENGINES}"
    REGISTRY_SERVICE_URL   = "${REGISTRY_SERVICE_URL}"
  }

  secret = notequal("", REGISTRY_TOKEN) ? ["id=registry_token,env=REGISTRY_TOKEN"] : []

  cache-from = notequal("", CACHE) ? ["${CACHE}"] : []
  cache-to   = notequal("", CACHE) ? ["${CACHE},mode=max,ignore-error=true"] : []
}

target "app-httpd" {
  context    = "./"
  dockerfile = "docker/httpd/Dockerfile"
  platforms  = ["linux/amd64"]

  tags = notequal("", REGISTRY) ? formatlist(
    GCP ? "${REGISTRY}/app-httpd:%s" : "${REGISTRY}:app-httpd-%s",
    compact(["latest", VERSION])
  ) : []
}

target "fleetbase-console" {
  context    = "./console"
  dockerfile = "Dockerfile"
  platforms  = ["linux/amd64"]

  tags = notequal("", REGISTRY) ? formatlist(
    "${REGISTRY}/fleetbase-console:%s",
    compact(["latest", VERSION])
  ) : []
}

// The console's source with its dependencies installed: the production stack builds the console from
// it on each server, because a production console takes its API address at build time.
target "fleetbase-console-builder" {
  context    = "./console"
  dockerfile = "Dockerfile"
  target     = "builder"
  platforms  = ["linux/amd64"]

  tags = notequal("", REGISTRY) ? formatlist(
    "${REGISTRY}/fleetbase-console-builder:%s",
    compact(["latest", VERSION])
  ) : []
}

target "fleetbase-api" {
  context    = "./"
  dockerfile = "docker/Dockerfile"
  target     = "app-release"
  platforms  = ["linux/amd64", "linux/arm64"]

  tags = notequal("", REGISTRY) ? formatlist(
    "${REGISTRY}/fleetbase-api:%s",
    compact(["latest", VERSION])
  ) : []

  // The same registry inputs as the "app" targets, so a release-style image can ship its extensions too.
  // Their defaults match docker/Dockerfile's, so the published image is built as before.
  args = {
    REGISTRY_FETCH_ENGINES = "${REGISTRY_FETCH_ENGINES}"
    REGISTRY_SERVICE_URL   = "${REGISTRY_SERVICE_URL}"
  }

  secret = notequal("", REGISTRY_TOKEN) ? ["id=registry_token,env=REGISTRY_TOKEN"] : []
}

target "fleetbase-socket" {
  context    = "./socket"
  dockerfile = "Dockerfile"
  platforms  = ["linux/amd64", "linux/arm64"]

  tags = notequal("", REGISTRY) ? formatlist(
    "${REGISTRY}/fleetbase-socket:%s",
    compact(["latest", VERSION])
  ) : []
}
