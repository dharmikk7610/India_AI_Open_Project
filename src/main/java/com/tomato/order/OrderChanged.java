package com.tomato.order;

import java.util.UUID;

/** Raised inside the transaction; listeners act after commit. */
public record OrderChanged(UUID orderId) {}
