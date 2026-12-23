<?php

// Caddy is the only way in, over the private compose network. Trusting it gives the API the visitor's own
// address (rate limits are per address) and https URLs.
return ['proxies' => ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16']];
