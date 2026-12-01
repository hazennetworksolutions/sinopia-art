package starter

// author is YOUR address: the key that signs Register and ClaimEngine and
// receives the author fee. Replace this placeholder before you deploy; core
// refuses a registration that the manifest author did not sign.
var author = address("g1wd5kummsd9sj6um5v9e8getj94sh2argxwxk8n") // placeholder

// AuthorFeeBps is your fee on every primary and secondary sale of a
// collection that uses this engine (0..500 = 0..5 %, capped by the platform;
// waived on your own collections).
const AuthorFeeBps = 100
