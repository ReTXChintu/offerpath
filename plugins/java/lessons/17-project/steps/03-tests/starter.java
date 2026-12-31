package app;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(TrackerController.class)
class TrackerControllerTest {
    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private TrackerService service;

    @Test
    void movesAnApplication() throws Exception {
        when(service.move(7, Status.APPLIED)).thenReturn(new Application(7, "Acme", "Java Developer", Status.APPLIED));

        mvc.perform(patch("/applications/7/status").contentType(MediaType.APPLICATION_JSON).content("""
                        {"status": "APPLIED"}"""))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("APPLIED"));
    }

    // TODO: POST, the 400s, the 404 and the 409
}
