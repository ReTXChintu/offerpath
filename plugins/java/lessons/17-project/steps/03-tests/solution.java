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
    void addsAnApplication() throws Exception {
        when(service.add("Acme", "Java Developer")).thenReturn(new Application(7, "Acme", "Java Developer", Status.SAVED));

        mvc.perform(post("/applications").contentType(MediaType.APPLICATION_JSON).content("""
                        {"company": "Acme", "title": "Java Developer"}"""))
                .andExpect(status().isCreated())
                .andExpect(header().string("Location", "/applications/7"))
                .andExpect(jsonPath("$.company").value("Acme"))
                .andExpect(jsonPath("$.title").value("Java Developer"))
                .andExpect(jsonPath("$.status").value("SAVED"));
    }

    @Test
    void refusesABlankTitle() throws Exception {
        refuses("""
                {"company": "Acme", "title": " "}""");
    }

    @Test
    void refusesABlankCompany() throws Exception {
        refuses("""
                {"company": "", "title": "Java Developer"}""");
    }

    private void refuses(String body) throws Exception {
        mvc.perform(post("/applications").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest());
        verify(service, never()).add(any(), any());
    }

    @Test
    void movesAnApplication() throws Exception {
        when(service.move(7, Status.APPLIED)).thenReturn(new Application(7, "Acme", "Java Developer", Status.APPLIED));

        mvc.perform(patch("/applications/7/status").contentType(MediaType.APPLICATION_JSON).content("""
                        {"status": "APPLIED"}"""))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("APPLIED"));
    }

    @Test
    void answers404ForAnUnknownApplication() throws Exception {
        when(service.move(8, Status.APPLIED)).thenThrow(new ApplicationNotFound(8));

        mvc.perform(patch("/applications/8/status").contentType(MediaType.APPLICATION_JSON).content("""
                        {"status": "APPLIED"}"""))
                .andExpect(status().isNotFound());
    }

    @Test
    void answers409ForAMoveThatIsNotAllowed() throws Exception {
        when(service.move(7, Status.OFFER)).thenThrow(new IllegalMove(Status.SAVED, Status.OFFER));

        mvc.perform(patch("/applications/7/status").contentType(MediaType.APPLICATION_JSON).content("""
                        {"status": "OFFER"}"""))
                .andExpect(status().isConflict());
    }
}
