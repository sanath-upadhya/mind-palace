package com.sanathupadhya.mindpalace.api;

import com.sanathupadhya.mindpalace.auth.OwnerAuthContext;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Lightweight owner token verification endpoint used by the frontend sign-in flow.
 */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    @GetMapping("/verify")
    public Map<String, Object> verifyOwner(HttpServletRequest request) {
        OwnerAuthContext context = OwnerAuthContext.from(request);
        return Map.of(
                "authEnabled", context.authEnabled(),
                "authenticated", context.ownerAuthenticated()
        );
    }
}
