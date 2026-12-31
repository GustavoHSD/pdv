fn main() {
    // Recompile when SQL migrations are added or modified so sqlx::migrate! picks them up.
    println!("cargo:rerun-if-changed=migrations");
}
